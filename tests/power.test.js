import { test } from 'node:test';
import assert from 'node:assert/strict';
import { powerOf, powerOfStats, winChance } from '../src/game/power.js';
import { CHARACTERS } from '../src/data/characters.js';
import { CHAR_RATING } from '../src/data/power.js';
import { expAt } from '../src/game/growth.js';

const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);

test('戦闘力: 全キャラに目盛りがあり、Lv1・振りなしは 1000 + キャラの強さ', () => {
  for (const id of ids) {
    assert.ok(Number.isFinite(CHAR_RATING[id]), id);
    assert.equal(powerOf(id, { exp: 0, awaken: 0, points: {} }), 1000 + CHAR_RATING[id]);
  }
});

test('戦闘力: ポイントを振る・覚醒すると上がり、振らずにレベルだけ上げても変わらない', () => {
  const id = 'nakata-ssr';
  const lv1 = powerOf(id, { exp: 0, awaken: 0, points: {} });
  assert.equal(powerOf(id, { exp: expAt(20), awaken: 0, points: {} }), lv1);
  assert.ok(powerOf(id, { exp: expAt(20), awaken: 0, points: { atk: 30 } }) > lv1);
  assert.ok(powerOf(id, { exp: 0, awaken: 3, points: {} }) > lv1);
});

test('戦闘力: バトルのステータスからも同じ値。勝つ見込みは合計の差で決まる', () => {
  const id = 'kazuma-sr';
  assert.equal(powerOfStats(id, { ...CHARACTERS[id].base }), 1000 + CHAR_RATING[id]);
  assert.equal(winChance(3000, 3000), 0.5);
  assert.ok(Math.abs(winChance(3400, 3000) - 10 / 11) < 1e-9);
});

import { byPower } from '../src/game/power.js';
import { newSave, newOwned } from '../src/game/save.js';

test('手持ちは戦闘力の高い順に並ぶ(同じなら SSR → SR、名前順)', () => {
  const s = newSave();
  s.roster = { 'sugai-sr': newOwned(), 'kazuma-ssr': newOwned(), 'nakata-sr': { ...newOwned(), exp: expAt(40), points: { atk: 60 } } };
  const order = byPower(s);
  const p = order.map(id => powerOf(id, s.roster[id]));
  assert.deepEqual([...p].sort((a, b) => b - a), p);
  assert.equal(order[0], 'kazuma-ssr');
  assert.equal(order.at(-1), 'sugai-sr');
});
