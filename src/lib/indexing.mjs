// One source of truth for which finished pages search engines may index.
export const INDEXABLE_PAGES = Object.freeze([
  { path: '/', lastmod: '2026-12-23' },
  { path: '/maker/', lastmod: '2026-12-23' },
  { path: '/pricing/', lastmod: '2026-12-23' },
  { path: '/contact/', lastmod: '2026-12-23' },
  { path: '/terms/', lastmod: '2026-12-23' },
  { path: '/privacy/', lastmod: '2026-12-23' },
]);

export const PRIVATE_PAGES = Object.freeze(['/success/', '/404/']);

export const INDEX_ROBOTS = 'index, follow, max-image-preview:large';
export const NOINDEX_ROBOTS = 'noindex, nofollow';

export function robotsForPath(path, isIndexable = false) {
  return isIndexable && INDEXABLE_PAGES.some(page => page.path === path) ? INDEX_ROBOTS : NOINDEX_ROBOTS;
}
