// Shopify's agent tools (Universal Commerce Protocol over MCP). Catalog and cart need no credentials.
import { getBrand } from './brands.js';
import { lensFor } from './categories.js';
import { chartFor, measurementsText, sizeOf, sizesOf } from './fit.js';

const PROFILE = 'https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/valid-with-capabilities.json';
const cache = new Map();

export async function ucp(shop, name, args) {
  const res = await fetch(`https://${shop}/api/ucp/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name, arguments: { meta: { 'ucp-agent': { profile: PROFILE } }, ...args } },
    }),
  });
  const json = await res.json();
  if (json.error) throw new Error(`Shopify ${name}: ${json.error.message}`);
  const r = json.result || {};
  if (r.structuredContent) return r.structuredContent;
  const text = r.content?.[0]?.text;
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}

const handleOf = (p) => p.handle || (p.url || '').split('/products/')[1]?.split(/[?#/]/)[0] || '';

const FRESH = 5 * 60 * 1000;
// The Cellar: live catalog from Shopify, merged with the brand's product knowledge. One page: the first 100 products.
export async function getCatalog(shop) {
  return (await firstPage(shop)).products;
}

async function firstPage(shop) {
  const hit = cache.get(shop);
  if (hit && Date.now() - hit.at < FRESH) return hit;
  const r = await ucp(shop, 'search_catalog', { catalog: { pagination: { limit: 100 } } });
  const entry = { at: Date.now(), products: shape(r.products), more: !!r.pagination?.has_next_page };
  cache.set(shop, entry);
  return entry;
}

const searches = new Map();
async function search(shop, query, limit = 12) {
  const key = shop + '|' + query.toLowerCase();
  const hit = searches.get(key);
  if (hit && Date.now() - hit.at < FRESH) return hit.products;
  const r = await ucp(shop, 'search_catalog', { catalog: { query, pagination: { limit } } });
  const products = shape(r.products);
  if (searches.size > 300) searches.clear();
  searches.set(key, { at: Date.now(), products });
  return products;
}

// What the advisor needs for one reply. A small store: every product. A large store: the products being discussed,
// what the store's own search finds for the shopper's words, then a few others. Sending every product with every
// message would be slow and expensive, and the first 100 alone can miss whole categories.
export async function catalogFor(shop, { handles = [], query = '', limit = 40 } = {}) {
  const { products, more } = await firstPage(shop);
  if (!more) return { products, more: false };
  const wanted = [...new Set(handles.filter(Boolean))];
  const quiet = (p) => p.catch(() => []); // A failed search must not break the reply.
  const [matches, ...byHandle] = await Promise.all([
    query.trim() ? quiet(search(shop, query.trim().slice(0, 200))) : [],
    ...wanted.map((h) => (products.some((p) => p.handle === h) ? [] : quiet(search(shop, h)))),
  ]);
  const pool = [...products, ...matches, ...byHandle.flat()];
  const discussed = wanted.map((h) => pool.find((p) => p.handle === h)).filter(Boolean);
  const seen = new Set();
  const unique = [...discussed, ...matches, ...products].filter((p) => !seen.has(p.handle) && seen.add(p.handle));
  return { products: unique.slice(0, Math.max(limit, discussed.length + matches.length)), more: true };
}

function shape(list) {
  const brand = getBrand();
  const enrichment = brand.knowledge;
  const known = Object.fromEntries(brand.catalog.map((k) => [k.handle, k]));
  return (list || []).map((p) => {
    const handle = handleOf(p);
    const k = known[handle] || {};
    const e = enrichment[handle] || {};
    const lens = lensFor(p);
    const ready = !!known[handle]; // set up: it has its own photos and facts. A new product in the store may not yet
    // The brand's own choice for each product comes first. The safety rules always win.
    const mode = lens.blocked ? 'none' : ready ? k.tryon_mode || 'none' : lens.mode;
    const variants = (p.variants || []).map((v) => ({
      id: v.id,
      title: v.title === 'Default Title' ? 'One size' : v.title,
      size: sizeOf(v),
      price: (v.price?.amount ?? 0) / 100,
      available: !!v.availability?.available,
    }));
    return {
      id: p.id,
      handle,
      title: p.title,
      url: p.url,
      currency: p.price_range?.min?.currency || 'USD',
      price_min: (p.price_range?.min?.amount ?? 0) / 100,
      price_max: (p.price_range?.max?.amount ?? 0) / 100,
      image: k.images?.[0] || p.media?.[0]?.url,
      images: k.images || (p.media || []).map((m) => m.url),
      type: k.type || p.categories?.find((c) => c.taxonomy === 'merchant')?.value || '',
      tryon_mode: mode,
      kind: lens.kind,
      focus: lens.focus,
      limit: lens.limit || '',
      image_blocked: lens.blocked,
      brand_view: ready,
      // The two first buttons. A product that isn't set up has no model or room to show, so its only image is the shopper's own photo.
      see_chip: ready ? { 'on-body': 'See it on a model', 'in-hand': 'See it in a hand', 'in-space': 'See it in a real space' }[mode] || null : { 'on-body': 'Try it on my photo', 'in-space': 'See it in my space' }[mode] || null,
      help_chip: lens.ask,
      accessory: lens.accessory,
      care: lens.care, // which health rules apply
      material: k.material || '',
      description: (k.description_html || p.description?.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      critical_details: e.critical_details || [],
      likely_doubts: e.likely_doubts || [],
      tip: e.tip || '',
      pairs_with: e.pairs_with || [],
      dimensions: e.dimensions || null,
      facts: e.facts || [],
      // Real brand photos, tagged: man / woman (worn by a model), space (in use), studio (product alone).
      views: k.views || (p.media || []).map((m) => ({ url: m.url, show: 'studio' })),
      photo_hint: k.photo_hint || '',
      measurements: measurementsText(chartFor(brand.profile, handle), variants),
      variants,
      sizes: sizesOf(variants),
    };
  });
}

export async function createCart(shop, variantId, quantity, country, discountCode = null) {
  const cart = { line_items: [{ item: { id: variantId }, quantity }], context: { address_country: country } };
  if (discountCode) cart.discounts = { codes: [discountCode] };
  const r = await ucp(shop, 'create_cart', { cart });
  const total = (r.totals || []).find((t) => t.type === 'total');
  return {
    ok: (r.line_items || []).length > 0,
    lines: (r.line_items || []).length,
    total: total ? total.amount / 100 : 0,
    currency: r.currency,
    checkout_url: r.continue_url,
    messages: (r.messages || []).map((m) => m.content),
  };
}
