import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memStorage, brokenStorage } from './helpers.js';
import { readText, writeText } from '../src/game/prefs.js';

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
