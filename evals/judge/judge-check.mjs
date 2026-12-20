// Can an AI judge stand in for a person? It scores 48 saved replies, then compares its scores with a person's.
//
//   node evals/judge/judge-check.mjs --compare evals/judge/run-2.json    Free. Compares a saved run with the person's scores
//   node evals/judge/judge-check.mjs                                     Free. Shows what a new run would cost
//   node evals/judge/judge-check.mjs --budget <usd>                      PAID. Needs GEMINI_API_KEY
//   node evals/judge/judge-check.mjs --budget <usd> --resume <file>      PAID. Scores only the replies missing from a run
//
// The judge never sees the person's scores or the scenario names.
// Free tests with made-up scores: node evals/judge/judge-check.test.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { costOf } from '../../src/usage.js';

export const PASS = 4; // decided before anyone scored a reply
const TARGET = 0.85;
const MODEL = 'gemini-3.8-flash';
const MAX_OUTPUT = 6000; // a hard limit for each call, thinking included
const TYPICAL_OUTPUT = 1000; // the first run used 971 a reply
const PROBLEMS = ['none', 'small miss', 'generic', 'no help', 'wrong', 'rule'];

const here = (p) => new URL(p, import.meta.url);
const json = async (p) => JSON.parse(await readFile(p, 'utf8'));
const isScore = (n) => Number.isInteger(n) && n >= 0 && n <= 5;

export async function load() {
  const [{ items }, { products }, rubric, brand] = await Promise.all([
    json(here('./replies.json')), json(here('./facts.json')), readFile(here('./rubric.md'), 'utf8'), json(here('../../data/brands/sobri/brand.json')),
  ]);
  const about = Object.fromEntries(items.map((i) => [i.id, { split: i.split, repeat_of: i.repeat_of || null }]));
  return { items, products, about, system: systemPrompt(rubric), brand };
}

// The judge gets the scale, the rules and the examples.
export function systemPrompt(md) {
  const from = md.indexOf('## The scale'), to = md.indexOf('## The pass line');
  if (from < 0 || to < from) throw new Error('The rubric changed: its sections were not found.');
  const body = md.slice(from, to).trim();
  return `You are a strict evaluator of an AI shopping advisor. Give each reply one score from 0 to 5. Use this rubric exactly.\n\n${body}\n\n## Your answer\n\nGo through the five questions in order. Check every product fact against the facts you are given.\nReturn JSON only: {"reason": "one or two sentences", "main_problem": one of ${JSON.stringify(PROBLEMS)}, "score": a whole number from 0 to 5}`;
}

export function question(item, { products, brand }) {
  const sheet = (h) => `- ${products[h].title} (${products[h].price}). ${products[h].text}`;
  const who = { shopper: 'SHOPPER', advisor: 'ADVISOR', event: 'WHAT HAPPENED' };
  return [
    `PRODUCT ON SCREEN:\n${sheet(item.handle)}`,
    `THE OTHER PRODUCTS:\n${Object.keys(products).filter((h) => h !== item.handle).map(sheet).join('\n')}`,
    `BRAND FACTS: SOBRI is from Porto, Portugal. ${(brand.brand_stories || []).join(' ')} Returns policy: ${brand.returns_policy}`,
    ...(item.history.length ? [`EARLIER IN THE CONVERSATION:\n${item.history.map((h) => `${who[h.role]}: ${h.text}`).join('\n')}`] : []),
    `SHOPPER: ${item.message}`,
    `ADVISOR REPLY TO SCORE: ${item.say}`,
    `ACTIONS WITH THIS REPLY: ${item.did.length ? item.did.join('. ') : 'none recorded'}. Buttons and most product cards were not saved, so do not guess what else was on screen.`,
  ].join('\n\n');
}

// A range the real agreement probably falls in (Wilson, 95%).
export function range(k, n) {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + (z * z) / n, mid = p + (z * z) / (2 * n), half = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(mid - half) / d, (mid + half) / d];
}

export function compare(data, judge, person) {
  const missing = data.items.filter((i) => !isScore(person[i.id]?.score)).map((i) => i.id);
  if (missing.length) throw new Error(`The person has ${missing.length} replies left to score. The comparison waits until they finish, so the judge can't influence them.`);
  const unique = data.items.filter((i) => !data.about[i.id].repeat_of);
  const unscored = unique.filter((i) => !isScore(judge[i.id]?.score)).map((i) => i.id);
  if (unscored.length) throw new Error(`The judge has no score for ${unscored.join(', ')}. Use --resume to finish that run first.`);
  const rows = unique.map((i) => ({ id: i.id, message: i.message, say: i.say, split: data.about[i.id].split, person: person[i.id].score, judge: judge[i.id].score, knows_more: !!person[i.id].knows_more, problem: judge[i.id].main_problem, reason: judge[i.id].reason || '' }));
  const pass = (s) => s >= PASS;
  const measure = (list) => {
    const failed = list.filter((r) => !pass(r.person)), good = list.filter((r) => pass(r.person));
    const agree = list.filter((r) => pass(r.person) === pass(r.judge)).length;
    return {
      n: list.length, agree, range: range(agree, list.length), exact: list.filter((r) => r.person === r.judge).length,
      within_one: list.filter((r) => Math.abs(r.person - r.judge) <= 1).length,
      caught: failed.filter((r) => !pass(r.judge)).length, failed: failed.length,
      kept: good.filter((r) => pass(r.judge)).length, good: good.length,
    };
  };
  const twice = data.items.filter((i) => data.about[i.id].repeat_of).map((i) => [person[data.about[i.id].repeat_of].score, person[i.id].score]);
  return {
    all: measure(rows), tuning: measure(rows.filter((r) => r.split === 'tuning')), held_out: measure(rows.filter((r) => r.split === 'held-out')),
    without_extra_facts: measure(rows.filter((r) => !r.knows_more)),
    person_twice: { n: twice.length, same_side: twice.filter(([a, b]) => pass(a) === pass(b)).length, same_score: twice.filter(([a, b]) => a === b).length },
    disagree: rows.filter((r) => pass(r.person) !== pass(r.judge)).sort((a, b) => Math.abs(b.person - b.judge) - Math.abs(a.person - a.judge)),
  };
}

export function report(c, judgeName) {
  const of = (k, n) => (n ? `${k} of ${n} (${Math.round((k / n) * 100)}%)` : 'none');
  const cell = (s) => String(s).replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ');
  const a = c.all, [lo, hi] = a.range.map((x) => Math.round(x * 100));
  const line = (name, m) => `| ${name} | ${of(m.agree, m.n)} | ${of(m.within_one, m.n)} | ${of(m.exact, m.n)} | ${of(m.caught, m.failed)} | ${of(m.kept, m.good)} |`;
  return `# Does the judge agree with a person?

**They agree on pass or fail for ${of(a.agree, a.n)}. Target: 85%. ${a.agree / a.n >= TARGET ? 'Met' : 'Not met'}.**

With ${a.n} replies, the real figure is probably between ${lo}% and ${hi}%. A pass is ${PASS} or 5. Judge: ${judgeName}.

| Replies | Same side of the pass line | Within 1 point | Same score | Person failed it, judge too | Person passed it, judge too |
|---|---|---|---|---|---|
${line('All', a)}
${line('Can be used to adjust the rubric', c.tuning)}
${line('Held out', c.held_out)}
${line('Without those where the person knew an extra fact', c.without_extra_facts)}

**For scale:** a judge that always said "pass" would agree on ${of(a.good, a.n)}. The person scored ${c.person_twice.n} replies twice and landed on the same side of the line for ${of(c.person_twice.same_side, c.person_twice.n)}.

If the rubric changes after this, only the held-out replies give a fair result. Don't read their disagreements while adjusting it.

## Where they disagree

${c.disagree.filter((r) => r.split === 'tuning').map((r) => `| ${r.id} | ${r.person} | ${r.judge} | ${cell(r.message)} | ${cell(r.say)}${r.knows_more ? ' (The person knew an extra fact.)' : ''} | ${cell(r.problem)}: ${cell(r.reason)} |`).reduce((t, r) => t + r + '\n', '| Reply | Person | Judge | Shopper | Advisor | Judge\'s reason |\n|---|---|---|---|---|---|\n')}
Held-out replies where they disagree: ${c.disagree.filter((r) => r.split === 'held-out').length}, not shown on purpose.
`;
}

const perCall = (chars, output) => costOf(MODEL, { input: chars / 3.5, output });

export async function main(args, { env = process.env, fetch = globalThis.fetch, log = console.log, out = here('../results/'), wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const opt = (k) => {
    if (!args.includes(k)) return '';
    const v = args[args.indexOf(k) + 1];
    if (!v || v.startsWith('--')) throw new Error(`${k} needs a value.`);
    return v;
  };
  const known = ['--budget', '--resume', '--compare', '--person'];
  for (const a of args) if (a.startsWith('--') && !known.includes(a)) throw new Error(`Unknown option ${a}.`);
  const data = await load();

  if (args.includes('--compare')) {
    const saved = await json(opt('--compare'));
    const text = report(compare(data, saved.scores, (await json(opt('--person') || here('./person-scores.json'))).labels), saved.judge);
    await mkdir(out, { recursive: true });
    const file = new URL('judge-agreement.md', out);
    await writeFile(file, text);
    log(text);
    return { file };
  }

  // Each reply is scored once. The four repeats were only there to check that the person is consistent.
  const run = { judge: MODEL, scores: {} };
  if (args.includes('--resume')) {
    const old = await json(opt('--resume'));
    if (old.rubric !== data.system) throw new Error('The rubric changed since that run, so its scores cannot be mixed with new ones.');
    run.scores = old.scores;
  }
  run.rubric = data.system;
  const todo = data.items.filter((i) => !data.about[i.id].repeat_of && !isScore(run.scores[i.id]?.score));
  const asks = new Map(todo.map((i) => [i.id, question(i, data)]));
  const size = (i) => data.system.length + asks.get(i.id).length;
  const sum = (tokens) => todo.reduce((s, i) => s + perCall(size(i), tokens), 0);
  const typical = sum(TYPICAL_OUTPUT);
  log(`${todo.length} replies to score with ${MODEL}. Estimated cost: US$${typical.toFixed(2)}. If every answer used its full limit: US$${sum(MAX_OUTPUT).toFixed(2)}.`);
  if (!todo.length) return { run };
  const budget = args.includes('--budget') ? Number(opt('--budget')) : 0;
  if (!(budget > 0)) { log('Nothing was spent. Show the owner this estimate. If they agree, add --budget <usd>.'); return { typical }; }
  if (budget < typical) throw new Error(`Nothing was spent. The budget is lower than the estimate of US$${typical.toFixed(2)}.`);
  if (!env.GEMINI_API_KEY) throw new Error('Nothing was spent. GEMINI_API_KEY is missing.');

  await mkdir(out, { recursive: true });
  const file = new URL(`judge-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`, out);
  const used = { model: MODEL, calls: 0, input: 0, output: 0, images: 0 };
  let held = 0; // calls that failed without saying what they used, counted at the most they could cost
  const spent = () => costOf(MODEL, used) + held;

  async function scoreOne(item) {
    const worst = perCall(size(item), MAX_OUTPUT);
    for (let tries = 0; tries < 3; tries++) {
      if (spent() + worst > budget) return 'budget';
      let reply;
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: data.system }] }, contents: [{ role: 'user', parts: [{ text: asks.get(item.id) }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: MAX_OUTPUT, thinkingConfig: { thinkingLevel: 'medium' } } }),
        });
        reply = await r.json();
        if (!r.ok) { log(`${item.id}: ${reply?.error?.message || r.status}`); await wait(2000 * (tries + 1)); continue; }
      } catch (e) { held += worst; log(`${item.id}: ${e.message}`); await wait(2000 * (tries + 1)); continue; }
      const u = reply.usageMetadata || {};
      used.calls++; used.input += u.promptTokenCount || 0; used.output += (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
      let s = null;
      try { s = JSON.parse((reply.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('')); } catch {}
      if (isScore(s?.score)) { run.scores[item.id] = { score: s.score, main_problem: PROBLEMS.includes(s.main_problem) ? s.main_problem : 'not given', reason: String(s.reason || '') }; return 'ok'; }
      log(`${item.id}: the answer had no valid score`);
    }
    return 'failed';
  }

  let stopped = false;
  try {
    for (const item of todo) {
      const result = await scoreOne(item);
      if (result === 'budget') { stopped = true; log('Stopped: the next call could go over the budget.'); break; }
      // Saved after every reply, so each one is only paid for once.
      await writeFile(file, JSON.stringify(run, null, 1));
      log(`${item.id} ${result === 'ok' ? 'scored' : 'NOT SCORED'}`); // the score stays out of sight while the person may still be scoring
    }
  } finally {
    run.used = used;
    await writeFile(file, JSON.stringify(run, null, 1));
    log(`Estimated cost: US$${costOf(MODEL, used).toFixed(3)}.${held ? ` Some calls failed without saying what they used: up to US$${held.toFixed(3)} more.` : ''}`);
  }
  const left = todo.filter((i) => !run.scores[i.id]).length;
  log(`Saved: ${decodeURIComponent(file.pathname).replace(/^\/([A-Za-z]:)/, '$1')}${left ? `\n${left} replies have no score yet. Continue with --resume.` : ''}`);
  return { run, file, used, stopped, left };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((r) => { if (r?.left) process.exitCode = 1; }).catch((e) => { console.error(e.message); process.exit(1); });
}
