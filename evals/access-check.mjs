// Who can call the API. Free: node evals/access-check.mjs
import assert from 'node:assert/strict';
import { allowed } from '../src/access.js';

const live = (p) => new URL('https://advisor.example.com' + p), here = (p) => new URL('http://localhost:8787' + p);
const env = { ACCESS_KEY: 'owner', STOREFRONT_KEY: 'store' };
assert.equal(allowed('', live('/api/advisor'), {}), false, 'no keys set: closed to the internet');
assert.equal(allowed('', here('/api/advisor'), {}), true, 'no keys set: open on this computer');
assert.equal(allowed('', live('/api/advisor'), env), false);
assert.equal(allowed('wrong', live('/api/advisor'), env), false);
assert.equal(allowed('store', live('/api/advisor'), env), true);
for (const p of ['/api/notebook', '/api/usage', '/api/outcome', '/api/gate']) {
  assert.equal(allowed('store', live(p), env), false, 'the public key cannot reach ' + p);
  assert.equal(allowed('owner', live(p), env), true);
}
assert.equal(allowed('', live('/api/usage'), { STOREFRONT_KEY: 'store' }), false, 'an owner key that is not set never matches');
console.log('All access checks passed.');
