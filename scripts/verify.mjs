// Release checks for the Cutterbase cookie cutter maker: static pages, real browser geometry, responsive UI.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { chromium } from 'playwright';
import { SITE } from '../src/lib/pilot.mjs';

const root = process.cwd(), dist = join(root, 'dist'), check = join(root, '.check');
mkdirSync(check, { recursive: true });
const passed = [], failed = [];
const yes = name => passed.push(name), no = (name, detail) => failed.push(`${name}: ${detail}`);

execFileSync('npx', ['astro', 'build'], { stdio: 'inherit', shell: true });
yes('Astro production build');

const files = [];
(function walk(dir) { for (const name of readdirSync(dir)) { const file = join(dir, name); if (statSync(file).isDirectory()) walk(file); else if (name.endsWith('.html')) files.push(file); } })(dist);
const expected = ['404.html', 'contact/index.html', 'index.html', 'maker/index.html', 'pricing/index.html', 'privacy/index.html', 'success/index.html', 'terms/index.html'];
if (JSON.stringify(files.map(f => relative(dist, f).replaceAll('\\', '/')).sort()) === JSON.stringify(expected)) yes('Eight expected software pages were built');
else no('Expected pages', files.map(f => relative(dist, f)).join(', '));

const forbidden = ['manual pilot', 'manual service', 'prepared by hand', 'hand-prepared', 'founding seller credit', '$12', 'browser workbench', 'human-delivered', 'Lorem ipsum', 'Example Toolbox', 'Unix timestamp', 'AI magic'];
const required = {
  'index.html': ['Turn your artwork into a cookie cutter STL', 'Open the cookie cutter maker', '$10', 'watertight'],
  'maker/index.html': ['id="maker-form"', 'id="svg-file"', 'id="finish-width"', 'id="wall-thickness"', 'id="cutter-height"', 'id="buy-button"', 'id="preview-svg"'],
  'pricing/index.html': ['Free preview', '$0', 'Cookie cutter STL export', '$10', 'once', 'no subscription', 'Waffo'],
  'privacy/index.html': ['Waffo', 'Cloudflare', '30 days'],
  'terms/index.html': ['Refunds', 'merchant of record', '$10'],
};
const ids = new Map(), links = [];
for (const file of files) {
  const rel = relative(dist, file).replaceAll('\\', '/'), html = readFileSync(file, 'utf8');
  ids.set(rel, new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])));
  if (!/<title>[^<]+<\/title>/.test(html)) no('Missing title', rel);
  if (!/<meta name="description" content="[^"]+"/.test(html)) no('Missing description', rel);
  if (!html.includes(`<link rel="canonical" href="${SITE.origin}/`)) no('Canonical', rel);
  if (!/<meta name="robots" content="noindex, nofollow"/.test(html)) no('Noindex meta', rel);
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) no('One H1 per page', rel);
  const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
  if (/[\u4e00-\u9fff]/.test(visible)) no('Chinese leaked to English page', rel);
  if (/Knowledge base|C:\\\\Users|\/Users\//.test(visible)) no('Local path leaked', rel);
  for (const token of forbidden) if (html.toLowerCase().includes(token.toLowerCase())) no('Old manual/credit wording remains', `${rel}: ${token}`);
  const readable = visible.replace(/\s+/g, ' ');
  for (const token of required[rel] || []) if (!html.includes(token) && !readable.includes(token)) no('Required software wording/control', `${rel}: ${token}`);
  for (const m of html.matchAll(/href="([^"]+)"/g)) links.push({ from: rel, href: m[1] });
}
for (const { from, href } of links) {
  if (/^(?:https?:|mailto:|tel:)/.test(href)) continue;
  const [pathAndQuery, fragment] = href.split('#'), pathOnly = pathAndQuery.split('?')[0];
  if (pathOnly.startsWith('/api/')) continue;
  const targetRel = pathOnly === '' ? from : pathOnly === '/' ? 'index.html' : /\.(?:css|js|png|svg|txt|xml)$/.test(pathOnly) ? pathOnly.slice(1) : pathOnly.replace(/^\/|\/$/g, '') + '/index.html';
  if (!existsSync(join(dist, targetRel))) no('Broken internal link', `${from} -> ${href}`);
  else if (fragment && !ids.get(targetRel)?.has(fragment)) no('Broken local fragment', `${from} -> ${href}`);
}
yes('Static metadata, noindex, software-only wording and internal-link audit');
for (const icon of ['favicon.svg', 'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png']) if (!existsSync(join(dist, icon)) || statSync(join(dist, icon)).size < 100) no('Missing icon', icon);
yes('Icons present in build');

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/api/config') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ mode: 'disabled', currency: 'USD', products: [{ key: 'export', label: 'Cookie cutter STL file', amount: '10.00', available: false }], version: 1 })); return; }
  if (p.endsWith('/')) p += 'index.html';
  const file = join(dist, p);
  if (!existsSync(file)) { res.writeHead(404, { 'content-type': types['.html'] }); res.end(readFileSync(join(dist, '404.html'))); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file));
});
await new Promise(resolve => server.listen(4399, '127.0.0.1', resolve));
const browser = await chromium.launch({ headless: true });
const base = 'http://127.0.0.1:4399';
const routes = ['/', '/maker/', '/pricing/', '/privacy/', '/terms/', '/contact/', '/success/'];

async function pageCheck(route, viewport, opts = {}) {
  const context = await browser.newContext({ viewport, javaScriptEnabled: opts.js !== false, colorScheme: opts.colorScheme || 'light' });
  const page = await context.newPage(), errors = [], external = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => { if (!req.url().startsWith(base) && !req.url().startsWith('data:')) external.push(req.url()); });
  const response = await page.goto(base + route, { waitUntil: 'networkidle' });
  await page.waitForTimeout(150);
  const state = await page.evaluate(() => {
    const bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
    return { width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, h1: document.querySelector('h1')?.textContent?.trim() || '', textLength: document.body.innerText.length, theme: document.documentElement.dataset.theme, brightness: (bg[0] + bg[1] + bg[2]) / 3 };
  }).catch(() => null);
  await context.close();
  return { route, viewport, status: response?.status(), errors, external, ...state };
}

for (const route of routes) for (const viewport of [{ width: 1440, height: 1000 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
  const r = await pageCheck(route, viewport);
  if (r.scrollWidth > r.width) no('Horizontal overflow', `${route} ${viewport.width}px: ${r.scrollWidth} > ${r.width}`);
  if (!r.textLength || !r.h1) no('Empty rendered page', `${route} ${viewport.width}px`);
  if (r.errors.length) no('Browser error', `${route}: ${r.errors.join('; ')}`);
  if (r.external.length) no('Unexpected external request', `${route}: ${r.external.join(', ')}`);
  if (r.brightness < 140) no('Default light theme', `${route}: brightness ${r.brightness}`);
}
yes('21 responsive light renders: no overflow, no browser errors, no external requests');
for (const route of routes) { const r = await pageCheck(route, { width: 1280, height: 900 }, { colorScheme: 'dark' }); if (r.theme !== 'light' || r.brightness < 140) no('Dark OS preference must still start light', `${route}: ${r.theme}/${r.brightness}`); }
for (const route of routes) { const r = await pageCheck(route + '?theme=dark', { width: 1280, height: 900 }); if (r.theme !== 'dark' || r.brightness >= 70) no('Explicit dark theme', `${route}: ${r.theme}/${r.brightness}`); }
yes('Default-light preference and explicit dark parameter verified');
const nojs = await pageCheck('/', { width: 1200, height: 900 }, { js: false });
if (nojs.textLength < 650 || !nojs.h1.includes('artwork')) no('No-JS content', `length ${nojs.textLength}, h1 ${nojs.h1}`);
yes('No-JavaScript landing content is complete');

// Exercise the actual maker JavaScript, not only the static markup. The API mode is mocked disabled here.
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/maker/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Watertight mesh', null, { timeout: 15000 });
  if (!(await page.locator('#buy-button').isDisabled())) no('Disabled payment mode', 'Buy button should not be enabled');
  if (!(await page.locator('#result-stats').isVisible())) no('Maker preview', 'Stats are not visible after initial render');
  await page.locator('[data-sample="star"]').click();
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('star'));
  await page.locator('#finish-width').fill('60');
  await page.locator('#generate-button').click();
  await page.waitForFunction(() => document.querySelector('#stat-size')?.textContent.startsWith('60.0'));
  const previewPath = await page.locator('#preview-svg path.cutter-shape').getAttribute('d');
  if (!previewPath || previewPath.length < 50) no('Maker drawing', 'No ring path rendered for star');
  // Load a real external-style SVG triangle through the browser file API.
  await page.locator('#finish-width').fill('80');
  await page.locator('#svg-file').setInputFiles({ name: 'triangle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,5 95,90 5,90"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('triangle.svg'));
  await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  // An open path must be refused rather than sold.
  await page.locator('#svg-file').setInputFiles({ name: 'open.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 10 L90 10 L90 90" fill="none" stroke="black"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Needs attention');
  const errorText = await page.locator('#form-error').innerText();
  if (!errorText.includes('open')) no('Open SVG refusal', errorText);
  if (!(await page.locator('#buy-button').isDisabled())) no('Invalid preview must disable buying', 'buy button enabled after error');
  if (errors.length) no('Maker JavaScript errors', errors.join('; '));
  else yes('Maker browser checks: auto sample, dimensions, SVG file parse, drawn ring, open-path refusal, disabled payment');
  await context.close();
}

for (const [name, viewport, url] of [
  ['desktop-home.png', { width: 1440, height: 1100 }, '/'],
  ['mobile-home.png', { width: 390, height: 844 }, '/'],
  ['desktop-maker.png', { width: 1440, height: 1120 }, '/maker/'],
  ['mobile-maker.png', { width: 390, height: 844 }, '/maker/'],
  ['desktop-pricing.png', { width: 1280, height: 1000 }, '/pricing/'],
  ['dark-home.png', { width: 1440, height: 1100 }, '/?theme=dark'],
]) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: name.startsWith('mobile') ? 2 : 1 });
  const page = await context.newPage(); await page.goto(base + url, { waitUntil: 'networkidle' });
  if (url === '/maker/') await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  await page.screenshot({ path: join(check, name), fullPage: false }); await context.close();
}
await browser.close(); server.close(); yes('Screenshots written to .check/');
console.log('\n' + passed.map(x => '  PASS  ' + x).join('\n'));
if (failed.length) { console.log('\n' + failed.map(x => '  FAIL  ' + x).join('\n')); process.exit(1); }
console.log('\nAll static, responsive and browser geometry checks passed. Payment opening is checked by API tests and deployed verification.');
