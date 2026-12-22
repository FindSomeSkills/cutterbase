// Read back the deployed search/indexing state. Writes only public, non-secret evidence.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { INDEXABLE_PAGES, INDEX_ROBOTS, NOINDEX_ROBOTS, PRIVATE_PAGES } from '../src/lib/indexing.mjs';
import { SITE } from '../src/lib/pilot.mjs';

const out = process.argv[2] || join('ops-evidence', 'latest-live');
mkdirSync(out, { recursive: true });
const checks = [];
const payloads = new Map();
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  if (!ok) console.error(`FAIL ${name}${detail ? ': ' + detail : ''}`);
}
function nameFor(path) {
  if (path === '/') return 'home';
  return path.replace(/^\/|\/$/g, '').replaceAll('/', '_') || 'root';
}
async function read(path, label = nameFor(path)) {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${SITE.origin}${path}${sep}cb=${Date.now()}`;
  const response = await fetch(url, { headers: { 'cache-control': 'no-cache' }, redirect: 'manual' });
  const body = await response.text();
  payloads.set(label, { path, status: response.status, headers: Object.fromEntries(response.headers), body });
  writeFileSync(join(out, `${label}.headers.txt`), [...response.headers].map(([k, v]) => `${k}: ${v}`).join('\n') + '\n');
  writeFileSync(join(out, `${label}.body.txt`), body);
  return payloads.get(label);
}
function metaRobots(html) {
  return html.match(/<meta name="robots" content="([^"]+)"/)?.[1] || '';
}
function pageSnapshot(html) {
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] || '';
  const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] || '';
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] || '';
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() || '';
  const links = [...html.matchAll(/<link[^>]+rel="([^"]+)"[^>]*>/g)].map(m => m[0]);
  const jsonLdTypes = [...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap(m => {
    try {
      const value = JSON.parse(m[1]);
      return (Array.isArray(value) ? value : value['@graph'] || [value]).map(item => item['@type'] || '').filter(Boolean);
    } catch { return ['INVALID_JSON_LD']; }
  });
  return { title, description, canonical, h1, robotsMeta: metaRobots(html), jsonLdTypes, links };
}

const summary = { checkedAt: new Date().toISOString(), site: SITE.origin, pages: {}, checks: [] };
for (const path of [...INDEXABLE_PAGES.map(page => page.path), ...PRIVATE_PAGES.filter(path => path !== '/404/')]) {
  const r = await read(path);
  const snapshot = pageSnapshot(r.body);
  summary.pages[path] = { status: r.status, ...snapshot, xRobotsTag: r.headers['x-robots-tag'] || '' };
  check(`${path} returns 200`, r.status === 200, `status ${r.status}`);
  check(`${path} canonical`, snapshot.canonical === SITE.origin + path, snapshot.canonical);
  if (INDEXABLE_PAGES.some(page => page.path === path)) {
    check(`${path} index meta`, snapshot.robotsMeta === INDEX_ROBOTS, snapshot.robotsMeta);
    check(`${path} no X-Robots-Tag`, !r.headers['x-robots-tag'], r.headers['x-robots-tag'] || '');
  } else {
    check(`${path} noindex meta`, snapshot.robotsMeta === NOINDEX_ROBOTS, snapshot.robotsMeta);
    check(`${path} noindex header`, r.headers['x-robots-tag'] === NOINDEX_ROBOTS, r.headers['x-robots-tag'] || '');
  }
}
const robots = await read('/robots.txt');
check('/robots.txt returns 200', robots.status === 200, `status ${robots.status}`);
check('/robots.txt allows crawling', /^\s*Allow:\s*\/\s*$/m.test(robots.body) && !/^\s*Disallow:\s*\/\s*$/m.test(robots.body), robots.body.trim());
check('/robots.txt declares sitemap', robots.body.includes(`Sitemap: ${SITE.origin}/sitemap.xml`), robots.body.trim());
const sitemap = await read('/sitemap.xml');
const locs = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const expectedLocs = INDEXABLE_PAGES.map(page => SITE.origin + page.path).sort();
check('/sitemap.xml returns 200', sitemap.status === 200, `status ${sitemap.status}`);
check('/sitemap.xml is XML', (sitemap.headers['content-type'] || '').includes('application/xml'), sitemap.headers['content-type'] || '');
check('/sitemap.xml exact public URL set', JSON.stringify([...locs].sort()) === JSON.stringify(expectedLocs), locs.join(', '));
check('/sitemap.xml excludes private pages', !locs.some(loc => loc.includes('/success/') || loc.includes('/404/')), locs.join(', '));
summary.sitemap = locs;
const configResponse = await read('/api/config', 'api-config');
check('/api/config returns 200', configResponse.status === 200, `status ${configResponse.status}`);
check('/api/config no-store', configResponse.headers['cache-control'] === 'no-store', configResponse.headers['cache-control'] || '');
let config = {};
try { config = JSON.parse(configResponse.body); } catch {}
const product = config.products?.[0];
summary.paymentConfig = { mode: config.mode, currency: config.currency, amount: product?.amount, available: product?.available };
check('production payment mode is live', config.mode === 'live', String(config.mode));
check('production product is available', product?.available === true, String(product?.available));
check('production currency is USD', config.currency === 'USD', String(config.currency));
check('production list price is 10.00', product?.amount === '10.00', String(product?.amount));

const browser = await chromium.launch({ headless: true });
try {
  for (const shot of [
    { name: 'desktop-home.png', viewport: { width: 1440, height: 1000 }, path: '/' },
    { name: 'mobile-home.png', viewport: { width: 390, height: 844 }, path: '/' },
    { name: 'desktop-maker.png', viewport: { width: 1440, height: 1000 }, path: '/maker/' },
  ]) {
    const context = await browser.newContext({ viewport: shot.viewport });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const response = await page.goto(SITE.origin + shot.path + '?cb=' + Date.now(), { waitUntil: 'networkidle' });
    if (shot.path === '/maker/') await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
    await page.screenshot({ path: join(out, shot.name), fullPage: false });
    check(`live screenshot ${shot.name}`, response?.status() === 200 && errors.length === 0, errors.join('; '));
    await context.close();
  }
} finally {
  await browser.close();
}
summary.checks = checks;
summary.passed = checks.filter(item => item.ok).length;
summary.failed = checks.filter(item => !item.ok).length;
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ out, passed: summary.passed, failed: summary.failed, paymentConfig: summary.paymentConfig, sitemap: summary.sitemap }, null, 2));
if (summary.failed) process.exitCode = 1;
