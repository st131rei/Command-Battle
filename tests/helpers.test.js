import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unit, battle } from './helpers.js';

// テスト用のユニットが本物と違う形だと、本物では起きることがテストでは起きない(2026-12-16 の調査 F4)
test('テスト用の unit() は createBattle のユニットと同じ項目を持つ', () => {
  const real = Object.keys(battle().units[0]).sort();
  assert.deepEqual(Object.keys(unit()).sort(), real);
});
