// Gate 0 release check: static truthfulness, internal links, responsive rendering and theme modes.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { chromium } from 'playwright';
import { ORDERING_OPEN, SITE } from '../src/lib/pilot.mjs';

const root = process.cwd();
const dist = join(root, 'dist');
const check = join(root, '.check');
mkdirSync(check, { recursive: true });
const passed = [];
const failed = [];
const yes = (name) => passed.push(name);
const no = (name, detail) => failed.push(`${name}: ${detail}`);

execFileSync('npx', ['astro', 'build'], { stdio: 'inherit', shell: true });
yes('Astro production build');

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) walk(file);
    else if (name.endsWith('.html')) files.push(file);
  }
})(dist);
const expected = ['404.html', 'contact/index.html', 'index.html', 'privacy/index.html', 'success/index.html', 'terms/index.html'];
if (JSON.stringify(files.map(f => relative(dist, f).replaceAll('\\', '/')).sort()) === JSON.stringify(expected)) yes('Only the six expected pages were built');
else no('Expected pages', files.map(f => relative(dist, f)).join(', '));

const requiredText = ['software isn\'t ready yet', 'turn one customer drawing into a cutter file for $10', '$10', '$12', 'refundable'];
if (!ORDERING_OPEN) requiredText.push('Ordering opens soon');
const forbiddenText = ['Example Toolbox', 'Unix timestamp', 'Lorem ipsum', 'Checkout pending approval', 'Start free', 'AI magic'];
const ids = new Map();
const links = [];
for (const file of files) {
  const rel = relative(dist, file).replaceAll('\\', '/');
  const html = readFileSync(file, 'utf8');
  ids.set(rel, new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])));
  if (!/<title>[^<]+<\/title>/.test(html)) no('Missing title', rel);
  if (!/<meta name="description" content="[^"]+"/.test(html)) no('Missing description', rel);
  if (!html.includes(`<link rel="canonical" href="${SITE.origin}/`)) no('Canonical', rel);
  if (!/<meta name="robots" content="noindex, nofollow"/.test(html)) no('Noindex meta', rel);
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) no('One H1 per page', rel);
  const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
  if (/[\u4e00-\u9fff]/.test(visible)) no('Chinese leaked to English page', rel);
  if (/Knowledge base|C:\\\\Users|\/Users\//.test(visible)) no('Local path leaked', rel);
  for (const token of forbiddenText) if (visible.includes(token)) no('Forbidden stale or claim text', `${rel}: ${token}`);
  for (const m of html.matchAll(/href="([^"]+)"/g)) links.push({ from: rel, href: m[1] });
}
const home = readFileSync(join(dist, 'index.html'), 'utf8');
for (const token of requiredText) if (!home.includes(token)) no('Required offer text', token);
if (ORDERING_OPEN) {
  if (/data-checkout="(?:pilot|credit)"/.test(home)) no('Open build still shows disabled checkout', 'data-checkout');
  if (home.includes('Preview note')) no('Open build still shows preview warning', 'Preview note');
} else {
  if (!home.includes('data-commerce-state="closed"')) no('Commerce state', 'closed state missing');
  if (!home.includes('Ordering opens soon') || !home.includes('Founding credit opens soon')) no('Closed checkout labels', 'missing');
  if (/<a[^>]+href="[^"]+"[^>]*>\s*Ordering opens soon/.test(home)) no('Disabled pilot offer is still a link', 'Ordering opens soon');
}
for (const { from, href } of links) {
  if (/^(?:https?:|mailto:|tel:)/.test(href)) continue;
  const [pathAndQuery, fragment] = href.split('#');
  const pathOnly = pathAndQuery.split('?')[0];
  if (pathOnly.startsWith('/api/')) continue;
  const targetRel = pathOnly === '' ? from
    : pathOnly === '/' ? 'index.html'
    : /\.(?:css|js|png|svg|txt|xml)$/.test(pathOnly) ? pathOnly.slice(1)
    : pathOnly.replace(/^\/|\/$/g, '') + '/index.html';
  if (!existsSync(join(dist, targetRel))) no('Broken internal link', `${from} -> ${href}`);
  else if (fragment && !ids.get(targetRel)?.has(fragment)) no('Broken local fragment', `${from} -> ${href}`);
}
yes('Static page metadata, offer-language and internal-link audit');
for (const icon of ['favicon.svg', 'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png']) {
  if (!existsSync(join(dist, icon)) || statSync(join(dist, icon)).size < 100) no('Missing icon', icon);
}
yes('Icons present in build');

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  let file = join(dist, p);
  if (!existsSync(file)) {
    file = join(dist, '404.html');
    res.writeHead(404, { 'content-type': types['.html'] });
    res.end(readFileSync(file));
    return;
  }
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(resolve => server.listen(4399, '127.0.0.1', resolve));
const browser = await chromium.launch({ headless: true });
const base = 'http://127.0.0.1:4399';

async function pageCheck(route, viewport, opts = {}) {
  const context = await browser.newContext({ viewport, javaScriptEnabled: opts.js !== false, colorScheme: opts.colorScheme || 'light' });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => { if (!req.url().startsWith(base) && !req.url().startsWith('data:')) external.push(req.url()); });
  const response = await page.goto(base + route, { waitUntil: 'networkidle' });
  await page.waitForTimeout(150);
  const state = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
    return {
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      h1: document.querySelector('h1')?.textContent?.trim() || '',
      textLength: document.body.innerText.length,
      theme: document.documentElement.dataset.theme,
      brightness: (bg[0] + bg[1] + bg[2]) / 3,
    };
  }).catch(() => null);
  await context.close();
  return { route, viewport, status: response?.status(), errors, external, ...state };
}

for (const route of ['/', '/privacy/', '/terms/', '/contact/', '/success/']) {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    const r = await pageCheck(route, viewport);
    if (r.scrollWidth > r.width) no('Horizontal overflow', `${route} ${viewport.width}px: ${r.scrollWidth} > ${r.width}`);
    if (!r.textLength || !r.h1) no('Empty rendered page', `${route} ${viewport.width}px`);
    if (r.errors.length) no('Browser error', `${route}: ${r.errors.join('; ')}`);
    if (r.external.length) no('Unexpected external request', `${route}: ${r.external.join(', ')}`);
    if (r.brightness < 140) no('Default light theme', `${route}: brightness ${r.brightness}`);
  }
}
yes('15 responsive light renders: no overflow, no browser errors, no external requests');

for (const route of ['/', '/privacy/', '/terms/', '/contact/', '/success/']) {
  const r = await pageCheck(route, { width: 1280, height: 900 }, { colorScheme: 'dark' });
  if (r.theme !== 'light' || r.brightness < 140) no('Dark OS preference must still start light', `${route}: ${r.theme}/${r.brightness}`);
}
for (const route of ['/', '/privacy/', '/terms/', '/contact/', '/success/']) {
  const r = await pageCheck(route + '?theme=dark', { width: 1280, height: 900 });
  if (r.theme !== 'dark' || r.brightness >= 70) no('Explicit dark theme', `${route}: ${r.theme}/${r.brightness}`);
}
yes('Default-light preference and explicit dark parameter verified');

const nojs = await pageCheck('/', { width: 1200, height: 900 }, { js: false });
if (nojs.textLength < 900 || !nojs.h1.includes('customer drawing')) no('No-JS content', `length ${nojs.textLength}, h1 ${nojs.h1}`);
yes('No-JavaScript landing content is complete');

// Save real browser screenshots for visual review. These are evidence, not substitute for reading the page.
for (const [name, viewport, url] of [
  ['desktop-home.png', { width: 1440, height: 1100 }, '/'],
  ['mobile-home.png', { width: 390, height: 844 }, '/'],
  ['desktop-pilot.png', { width: 1440, height: 1000 }, '/#pilot'],
  ['desktop-privacy.png', { width: 1280, height: 900 }, '/privacy/'],
]) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: name.startsWith('mobile') ? 2 : 1 });
  const page = await context.newPage();
  await page.goto(base + url, { waitUntil: 'networkidle' });
  await page.screenshot({ path: join(check, name), fullPage: false });
  await context.close();
}
await browser.close();
server.close();
yes('Screenshots written to .check/');

console.log('\n' + passed.map(x => '  PASS  ' + x).join('\n'));
if (failed.length) {
  console.log('\n' + failed.map(x => '  FAIL  ' + x).join('\n'));
  process.exit(1);
}
console.log(`\nAll checks passed. Ordering state: ${ORDERING_OPEN ? 'open links configured' : 'closed'}.`);
