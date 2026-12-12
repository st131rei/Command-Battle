import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, pick } from '../src/battle/rng.js';

test('同じシードなら同じ列', () => {
  const a = makeRng(42), b = makeRng(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

test('違うシードなら違う列', () => {
  assert.notEqual(makeRng(1)(), makeRng(2)());
});

test('0以上1未満', () => {
  const r = makeRng(1);
  for (let i = 0; i < 1000; i++) { const x = r(); assert.ok(x >= 0 && x < 1); }
});

test('pick は rng に従って要素を選ぶ', () => {
  assert.equal(pick(() => 0, ['a', 'b', 'c']), 'a');
  assert.equal(pick(() => 0.99, ['a', 'b', 'c']), 'c');
});
