import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from '../scripts/turn-tempo.mjs';

test('平均ターン時間は両速度で変更前の 2/3 以下', () => {
  // 変更前の scripts/turn-tempo.mjs の平均値 (ms)、seed 1〜300
  const before = { 1: 20302.763582966225, 2: 10925.095447870779 };
  const result = measure(300);
  for (const speed of [1, 2]) {
    assert.ok(result[speed].turn <= before[speed] / 1.5, JSON.stringify(result[speed]));
  }
});
