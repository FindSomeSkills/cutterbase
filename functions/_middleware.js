// Keep one public hostname. The pages.dev copy is a preview; www goes to the apex.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === 'www.cutterbase.com') {
    return Response.redirect(`https://cutterbase.com${url.pathname}${url.search}`, 301);
  }
  const response = await context.next();
  const headers = new Headers(response.headers);
  if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff');
  if (!headers.has('referrer-policy')) headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  if (url.pathname === '/success' || url.pathname.startsWith('/success/')) {
    headers.set('x-robots-tag', 'noindex, nofollow');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
