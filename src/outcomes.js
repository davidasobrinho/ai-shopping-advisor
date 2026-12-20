// Outcome Memory: what happened after delivery, turned into advice for the next shopper.
// Sample history comes from the brand folder; live outcomes from storage.
import { getBrand } from './brands.js';
import { addOutcomeRow, liveOutcomes } from './store.js';

const MIN_SAMPLE = 5; // never generalise from fewer outcomes than this

export async function addOutcome(env, shop, record) {
  await addOutcomeRow(env, shop, { ...record, at: new Date().toISOString() });
}

export async function allOutcomes(env, shop) {
  return [...(getBrand().outcomes?.records || []), ...(await liveOutcomes(env, shop))];
}

// Group by need and choice, and turn each group with enough outcomes into a note.
export async function insightsFor(env, shop, handle, all = null) {
  const recs = (all || (await allOutcomes(env, shop))).filter((r) => r.handle === handle);
  const byKey = {};
  for (const r of recs) (byKey[`${r.need}|${r.choice}`] ||= []).push(r);
  const notes = [];
  for (const group of Object.values(byKey)) {
    if (group.length < MIN_SAMPLE) continue;
    const kept = group.filter((r) => r.outcome === 'kept').length;
    const reasons = {};
    group.filter((r) => r.outcome !== 'kept' && r.reason).forEach((r) => (reasons[r.reason] = (reasons[r.reason] || 0) + 1));
    const top = Object.entries(reasons).sort((a, b) => b[1] - a[1])[0];
    notes.push({ need: group[0].need, choice: group[0].choice, n: group.length, kept, rate: kept / group.length, top_reason: top ? top[0] : null });
  }
  return notes;
}

export function insightText(notes) {
  if (!notes.length) return 'Fit notes: none recorded yet.';
  return (
    'What happened after delivery for past shoppers of this product (use it to advise; mention it lightly, never quote it as a statistic unless asked):\n' +
    notes.map((n) => `- Wanted ${n.need}, chose ${n.choice}: kept ${n.kept} of ${n.n}${n.top_reason && n.kept < n.n ? `; returns mostly "${n.top_reason}"` : ''}`).join('\n')
  );
}
