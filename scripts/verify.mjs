// Release checks for the Cutterbase cookie cutter maker: static pages, real browser geometry, responsive UI.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { chromium } from 'playwright';
import { SITE } from '../src/lib/pilot.mjs';
import { INDEXABLE_PAGES, PRIVATE_PAGES, INDEX_ROBOTS, NOINDEX_ROBOTS } from '../src/lib/indexing.mjs';
import { onRequest as middleware } from '../functions/_middleware.js';
import { CUTTERBASE_FAQ } from '../src/lib/cutterbase-facts.mjs';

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
const routeForFile = rel => rel === 'index.html' ? '/' : rel === '404.html' ? '/404/' : '/' + rel.replace(/\/index\.html$/, '/');
const expectedIndexableRoutes = INDEXABLE_PAGES.map(page => page.path);
const actualIndexableRoutes = [];
for (const file of files) {
  const rel = relative(dist, file).replaceAll('\\', '/'), html = readFileSync(file, 'utf8');
  const route = routeForFile(rel);
  ids.set(rel, new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])));
  if (!/<title>[^<]+<\/title>/.test(html)) no('Missing title', rel);
  if (!/<meta name="description" content="[^"]+"/.test(html)) no('Missing description', rel);
  if (!html.includes(`<link rel="canonical" href="${SITE.origin}/`)) no('Canonical', rel);
  if (expectedIndexableRoutes.includes(route)) {
    if (!html.includes(`<meta name="robots" content="${INDEX_ROBOTS}"`)) no('Public pages must allow indexing', rel);
    if (html.includes('noindex')) no('Noindex remains on public page', rel);
    actualIndexableRoutes.push(route);
  } else if (!PRIVATE_PAGES.includes(route) || !html.includes(`<meta name="robots" content="${NOINDEX_ROBOTS}"`)) {
    no('Private pages must stay noindex', rel);
  }
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) no('One H1 per page', rel);
  const visible = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
  if (/[\u4e00-\u9fff]/.test(visible)) no('Chinese leaked to English page', rel);
  if (/Knowledge base|C:\\\\Users|\/Users\//.test(visible)) no('Local path leaked', rel);
  for (const token of forbidden) if (html.toLowerCase().includes(token.toLowerCase())) no('Old manual/credit wording remains', `${rel}: ${token}`);
  const readable = visible.replace(/\s+/g, ' ');
  for (const token of required[rel] || []) if (!html.includes(token) && !readable.includes(token)) no('Required software wording/control', `${rel}: ${token}`);
  for (const m of html.matchAll(/href="([^"]+)"/g)) links.push({ from: rel, href: m[1] });
}
if (JSON.stringify([...actualIndexableRoutes].sort()) === JSON.stringify([...expectedIndexableRoutes].sort())) yes('Indexable pages match the sitemap allowlist exactly');
else no('Indexable page allowlist', `expected ${expectedIndexableRoutes.join(', ')}; got ${actualIndexableRoutes.join(', ')}`);
for (const { from, href } of links) {
  if (/^(?:https?:|mailto:|tel:)/.test(href)) continue;
  const [pathAndQuery, fragment] = href.split('#'), pathOnly = pathAndQuery.split('?')[0];
  if (pathOnly.startsWith('/api/')) continue;
  const targetRel = pathOnly === '' ? from : pathOnly === '/' ? 'index.html' : /\.(?:css|js|png|svg|txt|xml)$/.test(pathOnly) ? pathOnly.slice(1) : pathOnly.replace(/^\/|\/$/g, '') + '/index.html';
  if (!existsSync(join(dist, targetRel))) no('Broken internal link', `${from} -> ${href}`);
  else if (fragment && !ids.get(targetRel)?.has(fragment)) no('Broken local fragment', `${from} -> ${href}`);
}
yes('Static metadata, robots allowlist, software-only wording and internal-link audit');

const robotsFile = join(dist, 'robots.txt');
if (!existsSync(robotsFile)) no('robots.txt missing', robotsFile);
else {
  const robotsText = readFileSync(robotsFile, 'utf8');
  if (/^\s*Disallow:\s*\/\s*$/m.test(robotsText)) no('robots.txt blocks the site', robotsText);
  if (!/^\s*Allow:\s*\/\s*$/m.test(robotsText)) no('robots.txt must allow crawling', robotsText);
  if (!robotsText.includes(`Sitemap: ${SITE.origin}/sitemap.xml`)) no('robots.txt sitemap declaration', robotsText);
  if (!failed.some(item => item.startsWith('robots.txt'))) yes('robots.txt allows crawling and declares the canonical sitemap');
}
const sitemapFile = join(dist, 'sitemap.xml');
if (!existsSync(sitemapFile)) no('sitemap.xml missing', sitemapFile);
else {
  const sitemapXml = readFileSync(sitemapFile, 'utf8');
  const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const expectedLocs = expectedIndexableRoutes.map(path => SITE.origin + path).sort();
  if (JSON.stringify([...locs].sort()) !== JSON.stringify(expectedLocs)) no('sitemap URL set', `expected ${expectedLocs.join(', ')}; got ${locs.join(', ')}`);
  else yes('Sitemap lists only the six canonical public URLs');
  if (!sitemapXml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">') || !sitemapXml.trim().endsWith('</urlset>')) no('Sitemap XML wrapper', 'missing urlset namespace or closing tag');
  if (locs.some(loc => loc.includes('/success/') || loc.includes('/404/'))) no('Sitemap contains private URLs', locs.join(', '));
  const lastmods = [...sitemapXml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map(m => m[1]);
  if (lastmods.length !== expectedLocs.length || lastmods.some(value => !/^\d{4}-\d{2}-\d{2}$/.test(value))) no('Sitemap lastmod values', lastmods.join(', '));
}
const headersFile = join(dist, '_headers');
if (!existsSync(headersFile)) no('_headers missing from build', headersFile);
else {
  const beforeHeaderChecks = failed.length;
  const headerBlocks = readFileSync(headersFile, 'utf8').trim().split(/\r?\n\s*\r?\n/);
  const globalBlock = headerBlocks.find(block => block.trim().split(/\r?\n/)[0].trim() === '/*');
  if (!globalBlock || /x-robots-tag\s*:/i.test(globalBlock)) no('Global response headers still contain X-Robots-Tag', globalBlock || 'global block missing');
  for (const pattern of ['/success/', '/success/*']) {
    const block = headerBlocks.find(candidate => candidate.trim().split(/\r?\n/)[0].trim() === pattern);
    if (!block || !/x-robots-tag\s*:\s*noindex,\s*nofollow/i.test(block)) no('Success response must stay noindex', pattern);
  }
  const publicResponse = await middleware({ request: new Request('https://cutterbase.com/maker/'), next: async () => new Response('ok', { status: 200 }) });
  if (publicResponse.headers.has('x-robots-tag')) no('Middleware adds noindex to a public page', publicResponse.headers.get('x-robots-tag'));
  const successResponse = await middleware({ request: new Request('https://cutterbase.com/success/?intent=test'), next: async () => new Response('ok', { status: 200 }) });
  if (successResponse.headers.get('x-robots-tag') !== NOINDEX_ROBOTS) no('Middleware missing success noindex', successResponse.headers.get('x-robots-tag') || 'absent');
  if (failed.length === beforeHeaderChecks) yes('Global X-Robots-Tag removed; success headers stay scoped noindex in static headers and Functions middleware');
}
{
  const home = readFileSync(join(dist, 'index.html'), 'utf8');
  const homeText = home.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const blocks = [...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (blocks.length !== 1) no('Homepage structured data block count', String(blocks.length));
  try {
    const data = JSON.parse(blocks[0]?.[1] || '{}');
    const graph = data['@graph'] || [];
    const types = graph.map(item => item['@type']);
    for (const type of ['Organization', 'WebSite', 'WebPage', 'SoftwareApplication', 'FAQPage']) if (!types.includes(type)) no('Homepage structured data type', type);
    const app = graph.find(item => item['@type'] === 'SoftwareApplication');
    if (app?.offers?.price !== '10.00' || app?.offers?.priceCurrency !== 'USD') no('Structured price mismatch', JSON.stringify(app?.offers));
    if (JSON.stringify(data).match(/"aggregateRating"|"review"|"reviewRating"/)) no('Unsupported review/rating markup', 'homepage');
    const faq = graph.find(item => item['@type'] === 'FAQPage')?.mainEntity || [];
    if (faq.length !== CUTTERBASE_FAQ.length) no('FAQ markup count', String(faq.length));
    for (const item of CUTTERBASE_FAQ) {
      if (!homeText.includes(item.question) || !homeText.includes(item.answer)) no('FAQ answer must be visible', item.question);
      if (!faq.some(entry => entry.name === item.question && entry.acceptedAnswer?.text === item.answer)) no('FAQ markup mismatch', item.question);
    }
    if (failed.every(item => !item.startsWith('Homepage structured') && !item.startsWith('Structured price') && !item.startsWith('Unsupported review') && !item.startsWith('FAQ'))) yes('Homepage facts, FAQ copy and JSON-LD agree; price USD 10.00; no invented ratings/reviews');
  } catch (error) { no('Homepage JSON-LD parse', error.message); }
}
const llmsFile = join(dist, 'llms.txt');
if (!existsSync(llmsFile) || !readFileSync(llmsFile, 'utf8').includes(`Canonical site: ${SITE.origin}/`)) no('llms.txt fact sheet', llmsFile);
else yes('llms.txt fact sheet copied to build');
for (const icon of ['favicon.svg', 'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png']) if (!existsSync(join(dist, icon)) || statSync(join(dist, icon)).size < 100) no('Missing icon', icon);
yes('Icons present in build');

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };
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
  if ((await page.locator('[data-sample="star"]').getAttribute('aria-pressed')) !== 'true') no('Sample selection state', 'star not pressed');
  if (!(await page.locator('#sample-download').isVisible()) || !(await page.locator('#sample-download').getAttribute('href')).includes('kind=star')) no('Free sample download link', 'star sample link missing');
  await page.locator('#finish-width').fill('60');
  await page.locator('#generate-button').click();
  await page.waitForFunction(() => document.querySelector('#stat-size')?.textContent.startsWith('60.0'));
  if ((await page.locator('#generate-button').innerText()) !== 'Preview updated') no('Visible generate feedback', 'button did not confirm update');
  if (!(await page.locator('#sample-download').getAttribute('href')).includes('width=60')) no('Sample download follows settings', await page.locator('#sample-download').getAttribute('href'));
  const previewPath = await page.locator('#preview-svg path.cutter-shape').getAttribute('d');
  if (!previewPath || previewPath.length < 50) no('Maker drawing', 'No ring path rendered for star');
  // Load a real external-style SVG triangle through the browser file API.
  await page.locator('#finish-width').fill('80');
  await page.locator('#svg-file').setInputFiles({ name: 'triangle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,5 95,90 5,90"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('triangle.svg'));
  await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  if (await page.locator('[data-sample][aria-pressed="true"]').count()) no('Custom file selection state', 'sample button still pressed');
  if (await page.locator('#sample-download').isVisible()) no('Paid custom file must not offer a free download', 'sample link visible for custom SVG');
  // Dropping one SVG anywhere on the page uses the same parser without uploading it.
  await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="15" y="15" width="70" height="70" rx="8"/></svg>'], 'dropped.svg', { type: 'image/svg+xml' })); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('dropped.svg'));
  // Several closed elements become separate rings in one STL; overlapping solids merge into one ring.
  await page.locator('#svg-file').setInputFiles({ name: 'two-shapes.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="5" y="5" width="30" height="30"/><circle cx="75" cy="75" r="18"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('two-shapes.svg') && document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  if (!(await page.locator('#result-summary').innerText()).includes('2 separate cutter shapes')) no('Multi-shape SVG preview', await page.locator('#result-summary').innerText());
  if (!(await page.locator('#stat-size').innerText()).startsWith('80.0')) no('Multi-shape overall width', await page.locator('#stat-size').innerText());
  if (!(await page.locator('#preview-svg path.cutter-shape').getAttribute('d'))) no('Multi-shape preview drawing', 'missing cutter path');
  // A compound path with relative moves is split into absolute subpaths and accepted as two shapes.
  await page.locator('#svg-file').setInputFiles({ name: 'compound.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M5 20 l30 -15 l0 30 z m60 0 l30 -15 l0 30 z"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('compound.svg') && document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  if (!(await page.locator('#result-summary').innerText()).includes('2 separate cutter shapes')) no('Compound path subpaths', await page.locator('#result-summary').innerText());
  // Numeric closure without Z is valid; separate line strokes are still not areas.
  await page.locator('#svg-file').setInputFiles({ name: 'numeric-closure.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 10 L90 10 L90 90 L10 90 L10 10"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('numeric-closure.svg') && document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  await page.locator('#svg-file').setInputFiles({ name: 'closed-polyline.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polyline points="10,10 90,10 90,90 10,90 10,10"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('closed-polyline.svg') && document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  await page.locator('#svg-file').setInputFiles({ name: 'overlap.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="5" y="5" width="50" height="50"/><rect x="30" y="20" width="50" height="50"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent.includes('overlap.svg') && document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  if (!(await page.locator('#result-summary').innerText()).includes('The ring has 1 interior void')) no('Overlapping shapes must merge', await page.locator('#result-summary').innerText());
  // An open path must be refused rather than sold.
  await page.locator('#svg-file').setInputFiles({ name: 'open.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 10 L90 10 L90 90" fill="none" stroke="black"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Needs attention');
  const errorText = await page.locator('#form-error').innerText();
  if (!errorText.includes('open')) no('Open SVG refusal', errorText);
  if (!(await page.locator('#buy-button').isDisabled())) no('Invalid preview must disable buying', 'buy button enabled after error');
  if ((await page.locator('#source-name').innerText()) !== 'No valid outline loaded') no('Error source state', await page.locator('#source-name').innerText());
  if ((await page.locator('#preview-svg').getAttribute('data-rings')) !== null) no('Error preview state', 'stale rings remain');
  if (await page.locator('#sample-download').isVisible()) no('Invalid outline must hide sample download', 'sample link still visible');
  if ((await page.evaluate(() => document.activeElement?.id)) !== 'form-error') no('Error focus', await page.evaluate(() => document.activeElement?.id));
  // A path that misses closure by a fraction still must not be silently repaired.
  await page.locator('#svg-file').setInputFiles({ name: 'almost-closed.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 10 H90 V90 H10 V10.4"/></svg>') });
  await page.waitForTimeout(250);
  if (!(await page.locator('#form-error').innerText()).includes('open')) no('Near-closed SVG refusal', await page.locator('#form-error').innerText());
  await page.locator('#svg-file').setInputFiles({ name: 'circle-and-line.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/><line x1="30" y1="30" x2="30" y2="30"/></svg>') });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent === 'No valid outline loaded');
  if (!(await page.locator('#form-error').innerText()).includes('straight line')) no('Separate line strokes must not be silently dropped', await page.locator('#form-error').innerText());
  // Regression: a stroke-based, multi-element icon is refused with an explanation that survives a retry.
  const happyFaceIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#2329D6"><title>Happy Face</title><path d="M7.3 14 C8.1 15.8 10 17 12 17 C14 17 15.9 15.8 16.7 14"/><line x1="9" y1="9" x2="9" y2="9"/><line x1="15" y1="9" x2="15" y2="9"/><circle cx="12" cy="12" r="10"/></svg>';
  await page.locator('#svg-file').setInputFiles({ name: 'happy-face.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(happyFaceIcon) });
  await page.waitForFunction(() => document.querySelector('#source-name')?.textContent === 'No valid outline loaded');
  const iconError = await page.locator('#form-error').innerText();
  if (!iconError.includes('open') || !iconError.includes('filled silhouette')) no('Line-icon refusal explains required input', iconError);
  if (!(await page.locator('#generate-button').isDisabled())) no('Invalid outline disables generate', 'button should not invite an impossible generation');
  if ((await page.locator('#generate-button').innerText()) !== 'Fix the outline to generate') no('Invalid outline changes generate label', await page.locator('#generate-button').innerText());
  const afterGenerateRetry = await page.locator('#maker-form').evaluate(form => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    return { error: document.querySelector('#form-error').textContent, summary: document.querySelector('#result-summary').textContent, disabled: document.querySelector('#generate-button').disabled };
  });
  if (afterGenerateRetry.error !== iconError || afterGenerateRetry.summary !== iconError) no('Rejected SVG explanation survives generate retry', JSON.stringify(afterGenerateRetry));
  if (!afterGenerateRetry.disabled) no('Generate stays disabled after rejected SVG', 'disabled=false');
  if (errors.length) no('Maker JavaScript errors', errors.join('; '));
  else yes('Maker browser checks: visible update feedback, clean sample/error state, SVG parse, near-closed and open refusal, disabled payment');
  await context.close();
}

// Real touch context: sticky header must not cover anchors, controls must be 44px, and a tap must visibly confirm + reveal the new preview.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.locator('.scroll-cue').tap(); await page.waitForTimeout(700);
  const anchor = await page.evaluate(() => ({ head: document.querySelector('.site-header').getBoundingClientRect().bottom, target: document.querySelector('#samples').getBoundingClientRect().top }));
  if (anchor.target < anchor.head - 1) no('Sticky anchor overlap', JSON.stringify(anchor));
  const homeTargets = await page.locator('.theme-toggle, .site-nav a, .hero-text-link, .home-hero .button').evaluateAll(els => els.map(el => ({ text: el.textContent.trim().slice(0,25), h: el.getBoundingClientRect().height })));
  for (const target of homeTargets) if (target.h < 43.9) no('Home touch target below 44px', JSON.stringify(target));
  await page.goto(base + '/maker/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  await page.locator('.paste-box summary').tap();
  const makerTargets = await page.locator('.sample, .file-label, .paste-box summary, .quiet-button, #generate-button, #buy-button').evaluateAll(els => els.map(el => ({ text: el.textContent.trim().slice(0,25), h: el.getBoundingClientRect().height })));
  for (const target of makerTargets) if (target.h < 43.9) no('Maker touch target below 44px', JSON.stringify(target));
  await page.locator('#generate-button').tap(); await page.waitForTimeout(150);
  if ((await page.locator('#generate-button').innerText()) !== 'Preview updated') no('Touch generate feedback', 'no button confirmation');
  const reveal = await page.evaluate(() => ({ head: document.querySelector('.site-header').getBoundingClientRect().bottom, output: document.querySelector('#maker-output').getBoundingClientRect().top }));
  if (reveal.output < reveal.head - 1) no('Preview hidden by sticky header after tap', JSON.stringify(reveal));
  if (!(await page.locator('#maker-output').evaluate(el => el.classList.contains('is-fresh')))) no('Preview confirmation pulse', 'missing is-fresh');
  await page.waitForFunction(() => document.querySelector('#update-announcement')?.textContent.includes('Preview updated'));
  if (errors.length) no('Touch browser errors', errors.join('; ')); else yes('Touch checks: anchor clearing sticky header, 44px controls, visible update confirmation and preview reveal');
  await context.close();
}

// Contact must have a working web action even when the OS has no mail application.
{
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage(); await page.goto(base + '/contact/', { waitUntil: 'networkidle' });
  const compose = await page.locator('.contact-actions a.button').getAttribute('href');
  if (!compose?.startsWith('https://mail.google.com/mail/') || !compose.includes('hello%40cutterbase.com')) no('Gmail compose action', compose || 'missing');
  await page.locator('#copy-email').click(); await page.waitForFunction(() => document.querySelector('#copy-status')?.textContent.includes('copied'));
  let clipboard = ''; try { clipboard = await page.evaluate(() => navigator.clipboard.readText()); } catch {}
  if (clipboard !== 'hello@cutterbase.com') no('Copy email clipboard', clipboard || 'unreadable');
  if ((await page.locator('#copy-email').innerText()) !== 'Copied') no('Copy email button feedback', await page.locator('#copy-email').innerText());
  yes('Contact checks: Gmail compose link, clipboard copy and visible feedback'); await context.close();
}

// A gateway HTML page must become a plain-language checkout error, never raw JSON parser text.
{
  const context = await browser.newContext(); const page = await context.newPage();
  await page.route('**/api/config', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ mode: 'test', products: [{ key: 'export', available: true }] }) }));
  await page.route('**/api/checkout', route => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>bad gateway</h1>' }));
  await page.goto(base + '/maker/', { waitUntil: 'networkidle' }); await page.waitForFunction(() => document.querySelector('#mesh-status')?.textContent === 'Watertight mesh');
  if (!(await page.locator('#buy-button').isDisabled())) no('Free sample must not be sold again', 'buy button enabled for original heart sample');
  await page.locator('#svg-file').setInputFiles({ name: 'own-outline.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,5 95,90 5,90"/></svg>') });
  await page.waitForFunction(() => !document.querySelector('#buy-button').disabled && document.querySelector('#source-name')?.textContent.includes('own-outline.svg'));
  await page.locator('#buy-button').click(); await page.waitForFunction(() => /not available|try again/i.test(document.querySelector('#pay-status')?.textContent || ''));
  const message = await page.locator('#pay-status').innerText();
  if (message.includes('Unexpected token') || message.includes('not valid JSON')) no('Checkout gateway error leaked parser text', message);
  if (await page.locator('#buy-button').isDisabled()) no('Checkout failure restores buy button', 'still disabled');
  if ((await page.locator('#buy-button').innerText()) !== 'Pay & download STL') no('Checkout failure restores button label', await page.locator('#buy-button').innerText());
  yes('Checkout error handling: HTML gateway reply becomes a clear message and the button recovers'); await context.close();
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
