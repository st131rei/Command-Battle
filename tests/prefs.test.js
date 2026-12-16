import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, writeText } from '../src/game/prefs.js';

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };

test('readText / writeText: 書いたものを読める。無ければ null', () => {
  const s = mem();
  assert.equal(readText(s, 'k'), null);
  writeText(s, 'k', 'v');
  assert.equal(readText(s, 'k'), 'v');
});
test('readText / writeText: storage が無い・例外を出すときも止まらず null', () => {
  assert.equal(readText(null, 'k'), null);
  assert.equal(readText(broken, 'k'), null);
  assert.doesNotThrow(() => writeText(null, 'k', 'v'));
  assert.doesNotThrow(() => writeText(broken, 'k', 'v'));
});
