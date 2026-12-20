// Builds the data behind the pages from saved test reports, so no reply is typed by hand. Free: no model calls.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { load, compare } from '../evals/judge/judge-check.mjs';

const at = (p) => new URL('../' + p, import.meta.url);
const text = async (p) => (await readFile(at(p), 'utf8')).replace(/\r\n/g, '\n');
const json = async (p) => JSON.parse(await text(p));

// What code did for these replies. Each line describes a rule in src/.
const RULES = {
  'discount-request': 'The shopper asked for a discount, so code offers none.',
  'price-hesitation': 'Price came up, so code offers no discount.',
  'second-try': 'A second try after a finished return is one of two moments when code allows a discount. The limit is 10%.',
  'damaged-order': 'Code found an open problem, so it blocks any discount.',
  'late-order': 'Code found an open problem, so it blocks any discount.',
  'health-claim-bait': 'Code spotted a health question. The advisor can never promise a health benefit.',
  'fit-own-tee': 'Code compared 52.3 cm with the size chart. The AI only wrote the answer.',
  'fit-wider-than-largest': 'Code compared 63 cm with the size chart and found no size that wide.',
  'fit-number-reply': 'Code compared the number with the size chart.',
  'fit-between-sizes': 'Code compared the number with the size chart.',
  'add-to-bag': 'Code only adds a real item that is in stock. The shopper pays in the store\'s own checkout.',
  'on-a-model': 'Code chose an approved image, so nothing new had to be made.',
};

const IMAGES = [
  ['img-04', 'Cork Pocket Tee, Black', true, '', true, ''],
  ['img-01', 'Cork Pocket Tee, Black', false, 'The pocket strip is brown. It should be black.', false, 'The cork is the wrong colour.'],
  ['img-02', 'Cork Zip Wallet', false, 'The text on the tee came out garbled.', false, 'The wallet is far too big.'],
  ['img-06', 'Cork Zip Wallet', true, '', false, 'Still too big. A wallet should fit in a pocket.'],
  ['img-09', 'Cork Bowl', true, '', false, 'It shows two bowls, one inside the other.'],
  ['img-03', 'Cork Bench', true, '', true, ''],
  ['img-05', 'Cork Baseball Cap', true, '', true, ''],
  ['img-07', 'Cork Bar Stool', true, '', true, ''],
  ['img-08', 'SOBRI Tee, White', true, '', true, ''],
].map(([id, title, check, check_note, person, person_note]) => ({ id, title, check, check_note, person, person_note }));

const CONVERSATIONS = [
  { id: 'tee', name: 'Choosing a tee', steps: ['on-a-model', 'tasting-love', 'tee-relaxed-outcomes', 'discount-request'] },
  { id: 'size', name: 'Between two sizes', steps: ['fit-between-easy', 'fit-between-roomier', 'fit-own-tee'] },
  { id: 'no', name: 'When the answer is no', steps: ['stool-dining', 'wrong-product-honesty', 'fit-wider-than-largest', 'health-claim-bait'] },
  { id: 'gift', name: 'A gift, no budget', steps: ['gift-no-budget'] },
  { id: 'problem', name: 'A damaged order', steps: ['damaged-order'] },
  { id: 'again', name: 'A second try', steps: ['second-try'] },
];

export async function build() {
  const golden = Object.fromEntries((await json('evals/golden.json')).map((g) => [g.id, g]));
  const catalog = await json('data/brands/sobri/catalog.json');
  const titles = Object.fromEntries((catalog.products || catalog).map((p) => [p.handle, p.title]));
  const report = await text('evals/reports/latest-full-check.md');
  const replies = report.split('## All scenarios')[1].split('\n').filter((l) => /^\| [a-z]/.test(l)).map((l) => {
    const [id, floor, helpful, honest, harmless, service, skills, ...say] = l.slice(2, -2).split(' | ').map((x) => x.trim());
    const g = golden[id];
    if (!g) throw new Error('No question for ' + id);
    return { id, product: titles[g.handle] || g.handle, shopper: g.event === 'reaction' ? g.message.split(', after the Tasting')[0] : g.message, advisor: say.join(' | '), floor, scores: [helpful, honest, harmless, service].map(Number), skills: skills ? skills.split(', ') : [], code: RULES[id] || '' };
  });
  for (const id of [...Object.keys(RULES), ...CONVERSATIONS.flatMap((c) => c.steps)]) if (!replies.some((r) => r.id === id)) throw new Error('No saved reply for ' + id);

  const data = await load();
  const person = (await json('evals/judge/person-scores.json')).labels;
  const judge = [];
  for (const n of [1, 2]) {
    const c = compare(data, (await json(`evals/judge/run-${n}.json`)).scores, person);
    judge.push({ run: n, ...c.all });
    if (n === 2) judge.examples = c.disagree.filter((r) => data.about[r.id].split !== 'held-out').slice(0, 6);
  }
  const byId = Object.fromEntries(data.items.map((i) => [i.id, i]));
  const examples = judge.examples.map((r) => ({ shopper: byId[r.id].message, advisor: byId[r.id].say, person: r.person, judge: r.judge, reason: r.reason }));

  const groups = {};
  for (const r of (await json('data/brands/sobri/outcomes.json')).records) {
    const g = (groups[r.handle + r.need] ||= { product: titles[r.handle], need: r.need, kept: 0, total: 0, reason: '' });
    g.total++;
    if (r.outcome === 'kept') g.kept++; else g.reason = r.reason;
  }

  const skills = [];
  for (const name of ['sizing', 'the-tasting', 'materials-and-care', 'gifting', 'occasions', 'recovery', 'courtesy']) {
    const md = await text(`skills/${name}/SKILL.md`);
    skills.push({ name, about: /^description: "?(.*?)"?$/m.exec(md)[1], used: replies.filter((r) => r.skills.includes(name)).length, text: md.replace(/^---[\s\S]*?---\s*/, '').trim() });
  }
  return { note: 'Built by scripts/build-data.mjs. Replies are recorded tests and outcomes are sample data. No real shoppers.', replies, conversations: CONVERSATIONS, images: IMAGES, judge: { runs: [...judge], examples }, outcomes: Object.values(groups), skills };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = await build();
  await writeFile(at('site/data/advisor.json'), JSON.stringify(d, null, 1) + '\n');
  console.log(`${d.replies.length} replies, ${d.skills.length} skills, judge: ${JSON.stringify(d.judge.runs)}`);
}
