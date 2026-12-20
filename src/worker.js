// The advisor service: a Cloudflare Worker. The pages in site/ are static and call nothing here.
import { advise, card } from './advisor.js';
import { tasting, judgeImage } from './tryon.js';
import { getCatalog, catalogFor, createCart } from './shopify.js';
import { addOutcome, allOutcomes, insightsFor } from './outcomes.js';
import { addNote, listNotes } from './store.js';
import { usageSummary, setBalance } from './usage.js';
import { backupAnswer, backupImages } from './backup.js';
import { allowed } from './access.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-advisor-key',
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...CORS } });

const b64 = (buf) => {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!allowed(request.headers.get('x-advisor-key'), url, env)) return json({ error: 'access key required' }, 401);

    // An eval run on this computer brings the budget its owner agreed to. The live advisor ignores it.
    if (env.TEST_LOCK) env = { ...env, RUN_BUDGET: request.headers.get('x-run-budget') || '' };
    const shop = env.SHOP_DOMAIN;

    const note = (entry) => {
      const e = { at: new Date().toISOString(), ...entry };
      console.log(JSON.stringify(e));
      ctx.waitUntil(addNote(env, e).catch((err) => console.log(JSON.stringify({ kind: 'note_error', message: err.message }))));
    };

    let body = {};
    try {
      body = request.method === 'POST' ? await request.json() : {};

      if (url.pathname === '/api/usage') {
        if (request.method === 'POST') {
          const usd = Number(body.balance);
          if (body.balance == null || body.balance === '' || !(usd >= 0 && usd <= 5000)) return json({ error: 'not a valid balance' }, 400);
          await setBalance(env, usd);
        }
        return json(await usageSummary(env));
      }

      if (url.pathname === '/api/catalog') {
        const handle = url.searchParams.get('handle');
        const q = (url.searchParams.get('q') || '').slice(0, 100);
        const products = handle || q ? (await catalogFor(shop, { handles: [handle], query: q, limit: 1 })).products : await getCatalog(shop);
        if (!handle) return json(products.map(card));
        const p = products.find((x) => x.handle === handle);
        return p
          ? json({ ...card(p), description: p.description, images: p.images, views: p.views, variants: p.variants, sizes: p.sizes, critical_details: p.critical_details, tip: p.tip, likely_doubts: p.likely_doubts, photo_hint: p.photo_hint, facts: p.facts, dimensions: p.dimensions, measurements: p.measurements })
          : json({ error: 'not found' }, 404);
      }

      if (url.pathname === '/api/advisor') {
        const out = await advise(env, { ...body, shop });
        note({ kind: 'decision', shop, ...out.decision, message: body.message || null, say: out.say || null, silent: !!out.silent, cart: out.cart?.ok && !out.cart.pending ? out.cart.title : null, courtesy: out.courtesy?.moment || null, handoff: !!out.handoff });
        return json(out);
      }

      if (url.pathname === '/api/tryon') {
        const t0 = Date.now();
        const out = await tasting(env, { ...body, shop, origin: url.origin });
        note({ kind: 'tasting', shop, handle: body.handle, source: body.photo ? 'shopper' : 'brand', status: out.status, ready_made: !!out.ready_made, images: (out.attempts || []).filter((a) => a.gen_ms).length, ms: Date.now() - t0, attempts: (out.attempts || []).map((a) => ({ gen_ms: a.gen_ms, judge_ms: a.judge_ms, pass: a.verdict?.pass, issues: a.verdict?.issues })) });
        return json(out);
      }

      // Checks a saved image again, without making a new one.
      if (url.pathname === '/api/gate') {
        const p = (await getCatalog(shop)).find((x) => x.handle === body.handle);
        if (!p) return json({ error: 'not found' }, 404);
        const strip = (d) => d.replace(/^data:[^,]+,/, '');
        const product = body.product ? strip(body.product) : b64(await fetch(new URL(p.image, url)).then((r) => r.arrayBuffer()));
        return json(await judgeImage(env, p, product, strip(body.scene), strip(body.result), 'image/jpeg'));
      }

      if (url.pathname === '/api/cart') return json(await createCart(shop, body.variant_id, body.quantity || 1, body.country || env.DEFAULT_COUNTRY));

      // Outcome Memory: record what happened after delivery (a return, an exchange, a kept item).
      if (url.pathname === '/api/outcome') {
        const handle = body.handle || url.searchParams.get('handle');
        if (request.method === 'POST') {
          const rec = { handle, need: body.need, choice: body.choice, outcome: body.outcome, reason: body.reason || '' };
          await addOutcome(env, shop, rec);
          note({ kind: 'outcome', shop, ...rec });
        }
        const all = await allOutcomes(env, shop);
        return json({ ok: true, insights: await insightsFor(env, shop, handle, all), records: all.filter((r) => r.handle === handle).length });
      }

      if (url.pathname === '/api/event') {
        note({ ...body, kind: 'event', shop, at: new Date().toISOString() }); // a shopper's event can't pose as a decision
        return json({ ok: true });
      }

      if (url.pathname === '/api/notebook') return json({ entries: await listNotes(env, shop, 200) });

      return json({ error: 'not found' }, 404);
    } catch (err) {
      console.log(JSON.stringify({ kind: 'error', path: url.pathname, code: err.code || null, message: err.message }));
      // No credit, today's limit, or the model is down: still give the shopper something true. It's logged, so the owner can see it.
      if (['spend_cap', 'no_credit', 'model_error'].includes(err.code)) {
        const out = await (url.pathname === '/api/advisor' ? backupAnswer(shop, body, err.code) : url.pathname === '/api/tryon' ? backupImages(shop, body) : null);
        if (out) {
          note({ kind: 'backup', shop, handle: body.handle || null, reason: err.code, message: body.message || null, say: out.say || out.message });
          return json(out);
        }
        return json({ error: 'resting' }, 503);
      }
      return json({ error: 'Something went wrong.' }, 500); // the details are in the log
    }
  },
};
