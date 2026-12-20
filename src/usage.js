// What the models cost, and the limits that keep the credit from running out.
// Google has no way to read a prepaid balance from code. So the owner enters the balance shown in AI Studio,
// and every model call after that is recorded and subtracted. AI Studio is always right; this is an estimate.

// USD per million tokens. Output includes thinking. Source: ai.google.dev/gemini-api/docs/pricing.
// Google runs requests for gemini-3.5-flash on Gemini 3.6 Flash, so it has 3.6's price.
// Both 3.6 and 3.8 Flash double in price on 2027-01-01.
const flash = { get in() { return Date.now() < Date.UTC(2027, 0, 1) ? 0.75 : 1.5; }, get out() { return Date.now() < Date.UTC(2027, 0, 1) ? 3.75 : 7.5; } };
const PRICES = {
  'gemini-3.8-flash': flash,
  'gemini-3.6-flash': flash,
  'gemini-3.5-flash': flash,
  'gemini-3.5-flash-lite': { in: 0.3, out: 2.5 },
  'gemini-3.1-flash-image': { in: 0.5, out: 3, image: 0.067 },
};
const UNKNOWN = { in: 1.5, out: 7.5, image: 0.151 };

export function costOf(model, { input = 0, output = 0, images = 0 }) {
  const p = PRICES[model] || UNKNOWN;
  return (input * p.in + output * p.out) / 1e6 + images * (p.image || 0);
}

// Tokens as Gemini reports them. An image's own tokens are priced per image, so they are not counted twice.
export function readUsage(usage = {}, images = 0) {
  const made = (usage.candidatesTokensDetails || []).filter((d) => d.modality === 'IMAGE').reduce((s, d) => s + (d.tokenCount || 0), 0);
  const text = Math.max(0, (usage.candidatesTokenCount || 0) - (made || (images ? usage.candidatesTokenCount || 0 : 0)));
  return { input: usage.promptTokenCount || 0, output: text + (usage.thoughtsTokenCount || 0), images };
}

const today = () => new Date().toISOString().slice(0, 10);
const problem = (code, message) => Object.assign(new Error(message), { code });

// Before every model call.
export async function checkSpend(env) {
  // On a computer, paid calls are locked. Only an eval run with a budget the owner agreed to can open them.
  if (env.TEST_LOCK && !(Number(env.RUN_BUDGET) > 0)) throw problem('test_lock', 'Paid model calls are locked on this computer. Run the evals with --budget, after the owner agrees to the cost.');
  const cap = Number(env.DAILY_SPEND_CAP);
  if (!env.DB || !(cap > 0)) return;
  const r = await env.DB.prepare("SELECT coalesce(sum(usd), 0) AS usd FROM usage WHERE day = ?1 AND source = 'live'").bind(today()).first();
  if (r && r.usd >= cap) throw problem('spend_cap', 'The daily spending limit has been reached.');
}

export async function recordUsage(env, rows) {
  if (!env.DB || !rows.length) return;
  const add = env.DB.prepare('INSERT INTO usage (at, day, source, model, calls, input, output, images, usd) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)');
  await env.DB.batch(rows.map((x) => {
    const at = new Date().toISOString();
    return add.bind(at, at.slice(0, 10), x.source, x.model, x.calls, x.input, x.output, x.images, costOf(x.model, x));
  }));
}

// After every model call. A bookkeeping error must never break a shopper's reply, but it must be visible.
export async function track(env, model, usage, images = 0) {
  try {
    await recordUsage(env, [{ source: env.TEST_LOCK ? 'evals' : 'live', model, calls: 1, ...readUsage(usage, images) }]);
  } catch (e) {
    console.log(JSON.stringify({ kind: 'usage_error', message: e.message }));
  }
}

export async function setBalance(env, usd) {
  await env.DB.prepare('INSERT INTO credit (at, usd) VALUES (?1, ?2)').bind(new Date().toISOString(), usd).run();
}

export async function usageSummary(env) {
  const all = (sql, ...args) => env.DB.prepare(sql).bind(...args).all().then((r) => r.results);
  const [last] = await all('SELECT at, usd FROM credit ORDER BY id DESC LIMIT 1');
  const since = last?.at || '';
  const bySource = await all('SELECT source, sum(calls) calls, sum(images) images, sum(usd) usd FROM usage WHERE at > ?1 GROUP BY source', since);
  const days = await all('SELECT day, source, sum(calls) calls, sum(images) images, sum(usd) usd FROM usage GROUP BY day, source ORDER BY day DESC LIMIT 28');
  const models = await all('SELECT model, sum(calls) calls, sum(input) input, sum(output) output, sum(images) images, sum(usd) usd FROM usage WHERE at > ?1 GROUP BY model ORDER BY usd DESC', since);
  const [now] = await all("SELECT coalesce(sum(usd), 0) usd, coalesce(sum(calls), 0) calls FROM usage WHERE day = ?1 AND source = 'live'", today());
  const [img] = await all('SELECT images FROM budget WHERE day = ?1', today());
  const spent = bySource.reduce((s, x) => s + x.usd, 0);
  return {
    balance: last ? { entered: last.usd, at: last.at, spent, left: last.usd - spent } : null,
    today: { usd: now.usd, calls: now.calls, cap: Number(env.DAILY_SPEND_CAP) || null, images: img?.images || 0, image_cap: Number(env.DAILY_IMAGE_CAP || 10) },
    by_source: bySource, days, models,
  };
}
