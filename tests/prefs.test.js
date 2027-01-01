import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memStorage, brokenStorage } from './helpers.js';
import { readText, writeText, readJson, writeJson } from '../src/game/prefs.js';

test('readText / writeText: 書いたものを読める。無ければ null', () => {
  const s = memStorage();
  assert.equal(readText(s, 'k'), null);
  writeText(s, 'k', 'v');
  assert.equal(readText(s, 'k'), 'v');
});
test('readText / writeText: storage が無い・例外を出すときも止まらず null', () => {
  assert.equal(readText(null, 'k'), null);
  assert.equal(readText(brokenStorage, 'k'), null);
  assert.doesNotThrow(() => writeText(null, 'k', 'v'));
  assert.doesNotThrow(() => writeText(brokenStorage, 'k', 'v'));
});
test('readJson / writeJson: 書いたものを読める。無い・空・壊れている・null・例外なら fallback', () => {
  const s = memStorage();
  assert.equal(readJson(s, 'k', 'fb'), 'fb');
  writeJson(s, 'k', { a: 1 });
  assert.deepEqual(readJson(s, 'k', null), { a: 1 });
  for (const bad of ['', '{', 'null']) { s.setItem('k', bad); assert.equal(readJson(s, 'k', 'fb'), 'fb'); }
  s.setItem('k', '0');
  assert.equal(readJson(s, 'k', 'fb'), 0);
  assert.equal(readJson(brokenStorage, 'k', 'fb'), 'fb');
  assert.equal(readJson(null, 'k', 'fb'), 'fb');
  assert.doesNotThrow(() => writeJson(brokenStorage, 'k', { a: 1 }));
});
