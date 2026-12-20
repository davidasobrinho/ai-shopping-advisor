// Free tests for judge-check.mjs. Every score is made up, and a fake stands in for the network, so nothing can be spent.
// Usage: node evals/judge/judge-check.test.mjs
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compare, load, main, question, range, report } from './judge-check.mjs';

globalThis.fetch = () => { throw new Error('A test tried to use the real network.'); };
const dir = await mkdtemp(join(tmpdir(), 'judge-check-'));
const out = pathToFileURL(dir + '/');
const data = await load();
const unique = data.items.filter((i) => !data.about[i.id].repeat_of);
const env = { GEMINI_API_KEY: 'made-up' };
const quiet = { env, out, log: () => {}, wait: async () => {} };

// A fake Gemini.
function fake({ answer = () => ({ score: 4, main_problem: 'small miss', reason: 'made up' }), output = 500 } = {}) {
  const seen = { gemini: [] };
  const fetch = async (url, o = {}) => {
    const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body });
    if (!url.startsWith('https://generativelanguage.googleapis.com/')) throw new Error('unexpected address: ' + url);
    seen.gemini.push(JSON.parse(o.body));
    const a = answer(seen.gemini.length);
    if (a === 'error') return reply({ error: { message: 'busy' } }, false);
    return reply({ usageMetadata: { promptTokenCount: 5000, candidatesTokenCount: output }, candidates: [{ content: { parts: [{ text: typeof a === 'string' ? a : JSON.stringify(a) }] } }] });
  };
  return { fetch, seen };
}
const tests = {
  'no budget: no network at all': async () => { const f = fake(); await main([], { ...quiet, fetch: f.fetch }); assert.equal(f.seen.gemini.length, 0); },
  'a low budget or no key: nothing is spent': async () => {
    for (const [args, o, e] of [[['--budget', '0.01'], {}, env], [['--budget', '2'], {}, {}]]) {
      const f = fake(o); await assert.rejects(main(args, { ...quiet, env: e, fetch: f.fetch }), /Nothing was spent/); assert.equal(f.seen.gemini.length, 0);
    }
  },
  'a typo in an option stops the run': async () => { const f = fake(); await assert.rejects(main(['--budget', '2', '--resme', 'x'], { ...quiet, fetch: f.fetch }), /Unknown option/); assert.equal(f.seen.gemini.length, 0); },
  'a full run scores 48 replies once and reports its use': async () => {
    const f = fake(); const r = await main(['--budget', '2'], { ...quiet, fetch: f.fetch });
    assert.equal(f.seen.gemini.length, 48); assert.equal(Object.keys(r.run.scores).length, 48); assert.equal(r.left, 0);
    assert.deepEqual(r.used, { model: 'gemini-3.8-flash', calls: 48, input: 240000, output: 24000, images: 0 });
  },
  'never goes over the budget, and resume pays only for the rest': async () => {
    const f = fake({ output: 6000 }); const r = await main(['--budget', '0.8'], { ...quiet, fetch: f.fetch });
    assert.ok(r.stopped && r.left > 0);
    const { costOf } = await import('../../src/usage.js'); assert.ok(costOf('gemini-3.8-flash', r.used) <= 0.8);
    const g = fake(); const again = await main(['--budget', '2', '--resume', join(dir, r.file.pathname.split('/').pop())], { ...quiet, fetch: g.fetch });
    assert.equal(g.seen.gemini.length, r.left); assert.equal(again.left, 0);
  },
  'bad answers and errors are tried again, then left without a score': async () => {
    const f = fake({ answer: (n) => (n === 1 ? 'error' : n === 2 ? 'not json' : n <= 6 && n > 3 ? { score: 9 } : { score: 3, main_problem: 'generic', reason: '' }) });
    const r = await main(['--budget', '2'], { ...quiet, fetch: f.fetch }); assert.equal(r.left, 1); assert.equal(Object.keys(r.run.scores).length, 47);
  },
  'scores are never printed while the person may still be scoring': async () => {
    const lines = []; const f = fake({ answer: () => ({ score: 2, main_problem: 'no help', reason: 'SECRET' }) });
    await main(['--budget', '2'], { ...quiet, log: (x) => lines.push(x), fetch: f.fetch });
    assert.ok(!lines.join('\n').includes('SECRET')); assert.ok(lines.some((l) => /^r\d\d scored$/.test(l)));
  },
  'the judge sees the rules and facts, not scores or names': async () => {
    for (const i of unique) {
      const all = data.system + question(i, data);
      for (const word of ['person scored', 'evals/', 'held-out', i.scenario]) if (!(i.message + i.say).includes(word)) assert.ok(!all.includes(word), `${i.id} shows "${word}"`);
      assert.ok(all.includes(i.say) && all.includes(i.message) && all.includes('## The never rules'));
    }
  },
  'the comparison counts correctly': async () => {
    const person = Object.fromEntries(data.items.map((i, n) => [i.id, { score: n % 2 ? 5 : 2 }]));
    for (const i of data.items) { const r = data.about[i.id].repeat_of; if (r) person[i.id] = { score: person[r].score }; }
    const judge = Object.fromEntries(unique.map((i) => [i.id, { score: person[i.id].score, main_problem: 'none' }]));
    let c = compare(data, judge, person); assert.equal(c.all.agree, 48); assert.equal(c.all.exact, 48); assert.equal(c.person_twice.same_score, 4); assert.equal(c.tuning.n, 32); assert.equal(c.held_out.n, 16);
    const fails = unique.filter((i) => person[i.id].score === 2).slice(0, 8); for (const i of fails) judge[i.id] = { score: 5 };
    c = compare(data, judge, person); assert.equal(c.all.agree, 40); assert.equal(c.all.caught, c.all.failed - 8); assert.equal(c.all.kept, c.all.good); assert.equal(c.disagree.length, 8); assert.match(report(c, 'made up'), /40 of 48 \(83%\).*Not met/);
    const one = { ...judge, ...Object.fromEntries(fails.slice(0, 1).map((i) => [i.id, { score: 2 }])) }; assert.match(report(compare(data, one, person), 'made up'), /41 of 48 \(85%\)\. Target: 85%\. Met\./);
    // 3 and 4 are one point apart, but on different sides of the line.
    const near = unique[0].id; c = compare(data, { ...judge, [near]: { score: 3 } }, { ...person, [near]: { score: 4 } }); assert.ok(c.disagree.some((r) => r.id === near));
  },
  'no comparison until the person finishes': async () => { assert.throws(() => compare(data, {}, { r01: { score: 3 } }), /left to score/); },
  'held-out disagreements are counted, not shown': async () => {
    const person = Object.fromEntries(data.items.map((i) => [i.id, { score: 5 }])); const judge = Object.fromEntries(unique.map((i) => [i.id, { score: 0 }]));
    const text = report(compare(data, judge, person), 'made up'); const hidden = unique.filter((i) => data.about[i.id].split === 'held-out');
    for (const i of hidden) assert.ok(!text.includes(`| ${i.id} |`)); assert.match(text, /disagree: 16, not shown/);
  },
  'the files work from start to finish': async () => {
    const f = fake(); const r = await main(['--budget', '2'], { ...quiet, fetch: f.fetch }); const mine = join(dir, 'made-up-person.json');
    await writeFile(mine, JSON.stringify({ labels: Object.fromEntries(data.items.map((i) => [i.id, { score: 5 }])) }));
    const c = await main(['--compare', join(dir, r.file.pathname.split('/').pop()), '--person', mine], quiet); assert.match(await readFile(c.file, 'utf8'), /48 of 48 \(100%\)/);
  },
  'the likely range is right': async () => { const [lo, hi] = range(41, 48); assert.ok(Math.abs(lo - 0.728) < 0.005 && Math.abs(hi - 0.927) < 0.005, `${lo} ${hi}`); },
};
let bad = 0;
for (const [name, run] of Object.entries(tests)) try { await run(); } catch (e) { bad++; console.log(`✗ ${name}\n  ${e.message}`); }
await rm(dir, { recursive: true, force: true });
console.log(bad ? `${bad} of ${Object.keys(tests).length} judge test checks failed` : `All ${Object.keys(tests).length} judge test checks passed. Nothing was spent.`);
process.exit(bad ? 1 : 0);
