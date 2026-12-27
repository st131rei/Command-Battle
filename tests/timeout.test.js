import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withTimeout } from '../src/net/firebase.js';

test('withTimeout: 間に合えばその結果、間に合わなければ network-timeout', async () => {
  assert.equal(await withTimeout(Promise.resolve(3), 50), 3);
  await assert.rejects(withTimeout(Promise.reject(new Error('x')), 50), /x/);
  await assert.rejects(withTimeout(new Promise(() => {}), 10), e => e.code === 'network-timeout');
});
