// Free checks for the problem check in src/problem-check.js. A stand-in model, no paid calls.
// Usage: node evals/problem-check-check.mjs
import { problemCheck, problemPrompt, readOpen, readPackaging, PROBLEM_SYSTEM } from '../src/problem-check.js';

let failed = 0;
const check = (name, ok) => { if (!ok) { failed++; console.log(`FAIL ${name}`); } };
const answer = (data) => async () => ({ data, ms: 1, tokens: 10, input: 8 });

// Only a clear "false" lets a discount through.
check('false is not open', readOpen({ open: false }) === false);
check('true is open', readOpen({ open: true }) === true);
check('missing answer counts as open', readOpen({}) === true);
check('no data counts as open', readOpen(undefined) === true);
check('"false" as text counts as open', readOpen({ open: 'false' }) === true);

check('packaging false is not a complaint', readPackaging({ open: false, packaging: false }) === false);
check('missing packaging answer counts as a complaint', readPackaging({ open: false }) === true);

const env = { FAST_MODEL: 'test-model' };
const clear = await problemCheck(env, 'hi', [], answer({ open: false, packaging: false }));
check('clear answer lets a discount through', clear.open === false && clear.packaging === false);
const pack = await problemCheck(env, 'hi', [], answer({ open: false, packaging: true }));
check('packaging complaint is not open, but is flagged', pack.open === false && pack.packaging === true && pack.packaging_said === true);
const unclear = await problemCheck(env, 'hi', [], answer({ open: false }));
check('missing packaging answer blocks the discount, but is not taken as a complaint', unclear.packaging === true && unclear.packaging_said === false);
check('model says no problem', (await problemCheck(env, 'hi', [], answer({ open: false }))).open === false);
check('model says problem', (await problemCheck(env, 'hi', [], answer({ open: true }))).open === true);
check('unreadable answer counts as open', (await problemCheck(env, 'hi', [], answer({ say: 'hello' }))).open === true);
const failedCall = await problemCheck(env, 'hi', [], async () => { throw Object.assign(new Error('x'), { code: 'test_lock' }); });
check('a failed call counts as open and as packaging', failedCall.open === true && failedCall.packaging === true && failedCall.error === 'test_lock');
check('uses the fast model', failedCall.model === 'test-model');

// What the model is sent.
let sent;
await problemCheck(env, 'Do you have it in black?', [
  { role: 'shopper', text: 'My order arrived damaged' },
  { role: 'advisor', text: 'Sorry to hear that.' },
], async (_e, model, req) => { sent = { model, ...req }; return { data: { open: true } }; });
check('earlier shopper messages are sent', sent.parts[0].text.includes('My order arrived damaged'));
check('advisor messages are not sent', !sent.parts[0].text.includes('Sorry to hear that'));
check('latest message is sent', sent.parts[0].text.includes('Latest shopper message: Do you have it in black?'));
check('minimal thinking, steady answers', sent.think === 'minimal' && sent.temperature === 0);
check('no earlier block on a first message', !problemPrompt('hello').includes('Earlier'));
check('only the last six shopper messages', problemPrompt('x', Array.from({ length: 9 }, (_, i) => ({ role: 'shopper', text: `m${i}` }))).split('\n- ').length === 7);

console.log(failed ? `${failed} failed` : 'Problem check: all checks pass');
process.exit(failed ? 1 : 0);
