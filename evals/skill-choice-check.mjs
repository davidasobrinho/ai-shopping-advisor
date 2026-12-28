// Free checks for the skill chooser in src/skill-choice.js. A stand-in model, no paid calls.
// Usage: node evals/skill-choice-check.mjs
import { readFileSync } from 'node:fs';
import { chooseSkills, readSkills, SKILL_GUIDE, SKILL_NAMES, SKILL_SYSTEM, skillPrompt, withRules } from '../src/skill-choice.js';

let failed = 0;
const check = (name, ok) => { if (!ok) { failed++; console.log(`✗ ${name}`); } };

// The guide must say what each skill says about itself.
for (const k of SKILL_NAMES) {
  const md = readFileSync(new URL(`../skills/${k}/SKILL.md`, import.meta.url), 'utf8');
  const desc = (md.match(/^description:\s*"(.*)"\s*$/m) || [])[1];
  check(`${k}: the guide matches its SKILL.md description`, desc === SKILL_GUIDE[k]);
}

check('reads known skills', JSON.stringify(readSkills({ skills: ['sizing', 'gifting'] })) === '["sizing","gifting"]');
check('none is an answer', JSON.stringify(readSkills({ skills: [] })) === '[]');
check('an unknown skill makes the answer unreadable', readSkills({ skills: ['sizing', 'discounts'] }) === null);
check('a missing list is unreadable', readSkills({}) === null && readSkills(null) === null);
check('at most two', readSkills({ skills: ['sizing', 'gifting', 'occasions'] }).length === 2);

check('an open problem gets recovery alone', JSON.stringify(withRules(['gifting', 'occasions'], { problem: true })) === '["recovery"]');
check('a Tasting reaction keeps the-tasting first', withRules(['sizing'], { event: 'reaction' })[0] === 'the-tasting');
check('otherwise the model choice stands', JSON.stringify(withRules(['gifting'], {})) === '["gifting"]');

const env = {};
const asked = [];
const stub = (data) => async (e, model, req) => { asked.push({ model, req }); return { data, ms: 5, tokens: 9, input: 50 }; };
let r = await chooseSkills(env, { message: 'something for my sister', history: [{ role: 'shopper', text: 'hi' }, { role: 'advisor', text: 'Hello!' }] }, stub({ skills: ['gifting'] }));
check('uses the model answer', r.by === 'model' && r.skills.join() === 'gifting');
check('fast model, minimal thinking, steady answers', asked[0].model === 'gemini-3.5-flash-lite' && asked[0].req.think === 'minimal' && asked[0].req.temperature === 0);
check('advisor messages are not sent', !asked[0].req.parts[0].text.includes('Hello!'));
r = await chooseSkills(env, { message: 'what size should I get' }, async () => { throw Object.assign(new Error('x'), { code: 'timeout' }); });
check('a failed call falls back to the word lists', r.by === 'word lists' && r.skills.includes('sizing') && r.error === 'timeout');
r = await chooseSkills(env, { message: 'what size should I get' }, stub({ skills: ['size'] }));
check('an unreadable answer falls back to the word lists', r.by === 'word lists' && r.skills.includes('sizing'));
r = await chooseSkills(env, { message: 'gift for my dad', problem: true }, stub({ skills: ['gifting'] }));
check('code keeps the open-problem rule', r.skills.join() === 'recovery');
check('no earlier block on a first message', !skillPrompt('hello').includes('Earlier'));

console.log(failed ? `${failed} failed` : 'Skill choice: all checks pass');
process.exit(failed ? 1 : 0);
