// Who can call the API. Two keys, two reaches:
// - ACCESS_KEY (owner): everything.
// - STOREFRONT_KEY: sits in the theme's public page source, so it reaches only what the widget itself calls.
// With no keys set, the API only answers on this computer, so a forgotten secret can't open it to everyone.
const WIDGET_APIS = new Set(['/api/advisor', '/api/tryon', '/api/catalog', '/api/event', '/api/cart']);

export function allowed(key, url, env) {
  const owner = (env.ACCESS_KEY || '').trim();
  const storefront = (env.STOREFRONT_KEY || '').trim();
  if (!owner && !storefront) return ['localhost', '127.0.0.1'].includes(url.hostname);
  const given = (key || '').trim();
  if (!given) return false;
  return given === owner || (given === storefront && WIDGET_APIS.has(url.pathname));
}
