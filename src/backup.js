// When the model can't be used (no credit, or today's limit), the shopper still gets something true and useful.
// Nothing here calls a model: only recorded facts, the store's own words, its photos and live stock.
import { catalogFor } from './shopify.js';
import { asksHealth } from './categories.js';

const PROBLEM = /\b(damaged|broken|late|never arrived|missing|refund|return|complain\w*|wrong (item|size|order)|my order|danificad\w*|devolu\w*|encomenda)\b/i;
const SIZE = /\b(size|sizes|fit|fits|small|medium|large|xs|xl|between|tamanho|medidas?)\b/i;
const FABRIC = /\b(feel|fabric|material|soft|thin|thick|heavy|see[- ]?through|sheer|cotton|made of|tecido|transparente)\b/i;
const SKIP = new Set(['what', 'which', 'this', 'that', 'does', 'have', 'with', 'from', 'would', 'could', 'should', 'your', 'they', 'them', 'will', 'good', 'like', 'about', 'really', 'there', 'tell', 'more', 'product']);
const words = (t) => new Set(String(t || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 && !SKIP.has(w)));

const reply = (say, extra = {}) => ({ say, chips: [], show: [], ...extra });

export async function backupAnswer(shop, body, reason) {
  const decision = { rule: 'backup', reason, handle: body.handle || null };
  const msg = body.message || '';
  // These two never get product facts as an answer.
  if (asksHealth(msg)) return reply("I can't advise on health. Please ask a health professional whether this is right for you.", { decision });
  if (PROBLEM.test(msg)) return reply("I'm sorry about that. I can't help with orders right now. Please contact the store directly, so they can look into it.", { decision });

  const handle = body.focus || body.handle;
  const p = handle ? (await catalogFor(shop, { handles: [handle] }).catch(() => ({ products: [] }))).products.find((x) => x.handle === handle) : null;
  if (p && asksHealth(msg, p.care)) return reply("I can't advise on health. Please ask a health professional whether this is right for you or your child.", { decision });
  if (!p) return reply("I can't chat fully right now. Open a product, and I can share its recorded details and photos.", { decision });

  const big = /\b(how (big|wide|tall|long|high|deep)|dimensions?|measure\w*|cm|inches|fit (in|under|on)|tamanho|largura|altura)\b/i.test(msg) && p.dimensions ? `Its recorded size: ${p.dimensions}.` : '';
  const fabric = FABRIC.test(msg), size = SIZE.test(msg) && p.sizes.length > 1;
  // A brand's checked facts first. Otherwise, whole sentences from the store's own page.
  const known = p.facts.length ? p.facts : p.description.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 20 && s.length <= 180 && !/[A-Z]{3,}[a-z]/.test(s)).slice(0, 8);
  const asked = words(msg);
  const score = (f) => [...words(f)].filter((w) => asked.has(w)).length + (fabric && FABRIC.test(f) ? 1 : 0) + (size && /\b(fit|fits|size)\b/i.test(f) ? 1 : 0);
  const ranked = known.map((f, i) => ({ f, i, s: score(f) })).sort((a, b) => b.s - a.s || a.i - b.i);
  const facts = (ranked[0]?.s > 0 ? ranked.filter((x) => x.s > 0) : ranked).slice(0, 2).map((x) => x.f);
  const stock = size && !big ? `Sizes in stock: ${p.sizes.filter((z) => z.available).map((z) => z.size).join(', ') || 'none right now'}.` : '';
  const url = p.views?.find((v) => v.show === 'detail')?.url || p.views?.find((v) => v.show === 'studio')?.url || p.image;
  const told = (big ? [big] : [...facts, stock]).filter(Boolean);
  return reply(told.length ? `I can't chat fully right now, but here's what I know about the ${p.title}. ${told.join(' ')}` : `I can't chat fully right now. The details of the ${p.title} are on its product page.`, {
    // Only buttons that work without the model.
    chips: p.brand_view && p.see_chip ? [p.see_chip] : [],
    photo: fabric && url ? { handle: p.handle, title: p.title, url, checked: p.brand_view } : null,
    decision,
  });
}

export async function backupImages(shop, body) {
  const p = (await catalogFor(shop, { handles: [body.handle] }).catch(() => ({ products: [] }))).products.find((x) => x.handle === body.handle);
  if (!p?.image) return null;
  return { status: 'fallback', resting: true, mode: p.tryon_mode, message: "I can't make new images right now. Here are the store's own photos.", image: p.image, images: (p.views?.length ? p.views.map((v) => v.url) : [p.image]).slice(0, 4).map((url) => ({ url, real: true })), attempts: [] };
}
