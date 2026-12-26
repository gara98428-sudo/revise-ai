// Serve the SPA shell for client-side routes. Used by /auth and /app
// Functions so a root 404.html can return real HTTP 404s for unknown paths.
export async function serveSpa(context) {
  const url = new URL(context.request.url);
  const assetReq = new Request(new URL('/', url.origin), context.request);
  const asset = context.env && context.env.ASSETS
    ? await context.env.ASSETS.fetch(assetReq)
    : await fetch(assetReq);
  const headers = new Headers(asset.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'public, max-age=0, must-revalidate');
  return new Response(asset.body, { status: 200, headers });
}
