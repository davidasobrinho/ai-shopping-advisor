// Free checks for which skill is chosen and when a discount is allowed. No model calls.
// Usage: node evals/skills-check.mjs
import { readFile } from 'node:fs/promises';
import { pickSkills } from '../src/skill-routes.js';
import { courtesyFor, offersDiscount, openProblem, removeDiscounts } from '../src/courtesy.js';

const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const brand = { profile: await read('../data/brands/sobri/brand.json') };
const golden = await read('./golden.json');
const questions = Array.isArray(golden) ? golden : Object.values(golden).find(Array.isArray);

let n = 0, bad = 0;
const check = (name, ok) => { n++; if (!ok) { bad++; console.log('✗ ' + name); } };
const pick = (message, event = 'message') => pickSkills({ message, event });

// 1. The skill that should come first. Some messages could also match another skill.
const FIRST = {
  recovery: ['My order arrived damaged', 'You sent me the wrong size', 'My parcel never arrived', 'I want to return this because it is too small', 'I need to send this back, it does not fit', 'Where is my order? It is a gift', 'The gift wrap arrived damaged', 'My refund still hasn’t arrived', 'The stitching came undone before my trip'],
  sizing: ['Which size should I take?', 'Is it relaxed or tight?', 'Will it run small?'],
  gifting: ["It's a gift for my brother", 'A birthday present under $50'],
  occasions: ['I need something for a wedding', 'Something for our anniversary'],
  'materials-and-care': ['What is it made of?', 'Can I machine wash it?', 'Is it see-through?'],
  'the-tasting': ['Show me it on a model', 'How would it look in my room?'],
};
for (const [skill, messages] of Object.entries(FIRST)) for (const m of messages) check(`"${m}" should use ${skill} first. Got: ${pick(m).join(', ') || 'none'}`, pick(m)[0] === skill);
check('a reaction to an image should use the Tasting first', pick('Love it', 'reaction')[0] === 'the-tasting');

// 2. Messages that don't need a skill, even if some words look similar.
for (const m of ['Do you have it in black?', 'How much is it?', 'Do you ship to Spain?', 'Can I try it on in store?', 'I want to order this for my desk', 'Are you an AI?']) check(`"${m}" shouldn't use a skill. Got: ${pick(m).join(', ')}`, !pick(m).length);

// 3. The courtesy skill. Discounts are only for moments the brand chose, and never while a problem is open.
const offer = (message, history = [], memory = {}) => courtesyFor(brand, pick(message), { message, history }, memory)?.moment || null;
const said = (...texts) => texts.map((text) => ({ role: 'shopper', text }));
check('an occasion can have one', offer("I'm going to a wedding") === 'occasion');
check('a finished return can have one', offer("The last one didn't fit, so I sent it back") === 'second_try');
check('asking about returns earlier does not block one', offer("It's for a wedding", said('What is your return policy?')) === 'occasion');
check('only one per visit', offer("I'm going to a wedding", [], { courtesy_used: true }) === null);
check('asking for a discount does not get one', offer('Any discount for my wedding?') === null);
for (const m of ['Where is my order? I need it for a wedding', "My order still hasn't come and the wedding is on Saturday", "I need to send this back, it's for my anniversary", "My order is delayed and it's for a wedding", 'The stitching came undone before my trip', 'My order arrived damaged and the wedding is tomorrow', "The last one didn't fit and the refund hasn't arrived", "I haven't received my refund, and it's for a wedding", 'I want to exchange it before the wedding', 'I sent it back but the replacement arrived damaged', "My last parcel turned up looking like a mess. This one is a present for my cousin's wedding.", 'My parcel arrived crushed and it is for a wedding', 'The box came soaked, and I need a gift for a trip']) check(`no discount while a problem is open: "${m}". Got: ${offer(m)}`, offer(m) === null);
check('a problem mentioned earlier in the visit also blocks one', offer("It's for a wedding", said('Where is my order?')) === null);
check('so does one before another message', offer("It's for a wedding", said('My order arrived damaged', 'Do you have this in black?')) === null);

for (const m of ['What is your return policy?', "Can I return it if it doesn't fit?", 'Will the order arrive before Christmas?', 'I want to give it to my mum', 'Is the print coming off after washing?', 'I got the wrong impression', 'Where is the order button?', 'Is the delivery late at night?', "I'm waiting for a wedding invitation", "The wallet didn't work out for me, I sent it back", 'It arrived quickly, looking great', 'The package came today, I love it', 'When will the order turn up?']) check(`not an open problem: "${m}"`, !openProblem(m));

// The last check on the AI's reply. The advisor and the evals share this rule.
for (const m of ["I'll take 10% off if you'd like it.", 'You can get 10 % off.', 'Here is a 10%-off code.', 'You can save 10% today.', 'I can give you 15 percent off.', 'I have a discount for you.', 'I can take something off your order.', "I don't have a code, but I can take 10% off."]) check(`should be found as an offer: "${m}"`, offersDiscount(m));
for (const m of ['It is 100% organic cotton.', 'It is 95% cotton and 5% elastane.', "I can't offer a discount.", "We don't have discount codes.", 'I can’t take 10% off.', 'The strap comes off easily.', 'It is 50% cotton, so it feels softer.']) check(`not an offer: "${m}"`, !offersDiscount(m));
check('removes only the offer', removeDiscounts("I'm sorry about that. I'll take 10% off if you'd like it. It is 100% organic cotton.") === "I'm sorry about that. It is 100% organic cotton.");

// 4. The skills expected by the saved eval questions. The eval runner doesn't check these, so this does.
const last = (q) => [...(q.history || [])].reverse().find((h) => h.role === 'shopper')?.text || '';
const chosen = (q) => { const m = q.message || ''; return pick(m.trim().split(/\s+/).length < 4 ? `${last(q)} ${m}` : m, q.event || 'message'); };
const expected = questions.filter((q) => q.expect?.skill);
const missed = new Set(expected.filter((q) => !chosen(q).includes(q.expect.skill)).map((q) => q.id));

// Known gaps. They don't fail this check, but new gaps do. A fixed gap also fails, as a reminder to remove it from this list.
const GOLDEN_GAPS = ['gift-dad-traveller', 'fit-between-how-sure', 'fit-between-easy', 'fit-knit-between'];
for (const q of expected) if (missed.has(q.id) !== GOLDEN_GAPS.includes(q.id)) check(missed.has(q.id) ? `new gap: ${q.id} should use ${q.expect.skill}` : `fixed: remove ${q.id} from the known gaps`, false); else n++;
const WORDING_GAPS = [['It fits my style', 'sizing'], ['That is a small detail I love', 'sizing'], ['Is it present in other colours?', 'gifting'], ['Is late delivery possible?', 'recovery'], ['I work in event planning', 'occasions']];
for (const [m, wrong] of WORDING_GAPS) check(`fixed: remove "${m}" from the known gaps`, pick(m).includes(wrong));

console.log(bad ? `${bad} of ${n} skill and discount checks failed` : `All ${n} skill and discount checks passed. Known gaps: ${GOLDEN_GAPS.length} of ${expected.length} saved skill expectations, and ${WORDING_GAPS.length} confusing phrases.`);
process.exit(bad ? 1 : 0);
