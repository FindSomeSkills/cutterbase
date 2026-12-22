import { INDEXABLE_PAGES } from '../lib/indexing.mjs';
import { SITE } from '../lib/pilot.mjs';

export function GET() {
  const urls = INDEXABLE_PAGES.map(({ path, lastmod }) =>
    `  <url><loc>${SITE.origin}${path}</loc><lastmod>${lastmod}</lastmod></url>`,
  ).join('\n');
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n');
  return new Response(xml, {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
}
