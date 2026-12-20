// Storage for the Notebook, live outcomes and the daily image budget.
// Uses Cloudflare D1 when the DB binding exists (deployed), and memory otherwise (local dev and tests).
const mem = { notes: [], outcomes: [], budget: new Map() };

export async function addNote(env, entry) {
  if (env.DB) {
    await env.DB.prepare('INSERT INTO notebook (at, shop, kind, data) VALUES (?1, ?2, ?3, ?4)').bind(entry.at, entry.shop || '', entry.kind, JSON.stringify(entry)).run();
    return;
  }
  mem.notes.unshift(entry);
  if (mem.notes.length > 500) mem.notes.length = 500;
}

export async function listNotes(env, shop, limit = 200) {
  if (env.DB) {
    const r = await env.DB.prepare('SELECT data FROM notebook WHERE shop = ?1 ORDER BY id DESC LIMIT ?2').bind(shop, limit).all();
    return r.results.map((x) => JSON.parse(x.data));
  }
  return mem.notes.filter((n) => n.shop === shop).slice(0, limit);
}

export async function addOutcomeRow(env, shop, rec) {
  if (env.DB) {
    await env.DB.prepare('INSERT INTO outcomes (shop, handle, need, choice, outcome, reason, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(shop, rec.handle, rec.need, rec.choice, rec.outcome, rec.reason || '', rec.at).run();
    return;
  }
  mem.outcomes.push({ shop, ...rec });
}

export async function liveOutcomes(env, shop) {
  if (env.DB) {
    const r = await env.DB.prepare('SELECT handle, need, choice, outcome, reason, at FROM outcomes WHERE shop = ?1').bind(shop).all();
    return r.results.map((x) => ({ ...x, live: true }));
  }
  return mem.outcomes.filter((o) => o.shop === shop).map((o) => ({ ...o, live: true }));
}

// Daily cap on generated images, across all shoppers, so a public link cannot drain the budget.
export async function takeImageBudget(env, n = 1) {
  const cap = Number(env.DAILY_IMAGE_CAP || 10);
  const day = new Date().toISOString().slice(0, 10);
  if (env.DB) {
    await env.DB.prepare('INSERT INTO budget (day, images) VALUES (?1, 0) ON CONFLICT(day) DO NOTHING').bind(day).run();
    const r = await env.DB.prepare('UPDATE budget SET images = images + ?2 WHERE day = ?1 AND images + ?2 <= ?3 RETURNING images').bind(day, n, cap).first();
    return { ok: !!r, used: r ? r.images : cap, cap };
  }
  const used = mem.budget.get(day) || 0;
  if (used + n > cap) return { ok: false, used, cap };
  mem.budget.set(day, used + n);
  return { ok: true, used: used + n, cap };
}
