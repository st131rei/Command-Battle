import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GROWTH, STAT_KEYS, levelOf, pointsTotal, pointsLeft, affectionMul, capOf, statsOf,
  train, feedCandy, assign, resetPoints,
} from '../src/game/growth.js';
import { newSave, normalize } from '../src/game/save.js';

const own = (o = {}) => ({ awaken: 0, exp: 0, affection: 100, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 }, ...o });
const withChar = (o = {}, extra = {}) => ({ ...newSave(), ...extra, roster: { 'p1-sr': own(o) } });
// 累計経験値: Lv L に到達するのに必要な合計
const expFor = L => { let t = 0; for (let l = 1; l < L; l++) t += 10 * l + 10; return t; };

test('定数', () => {
  assert.deepEqual(STAT_KEYS, ['hp', 'mp', 'atk', 'def', 'spd', 'foc']);
  assert.equal(GROWTH.expPerTraining, 100);
  assert.equal(GROWTH.maxLevel, 50);
  assert.equal(GROWTH.pointsPerLevel, 3);
  assert.deepEqual(GROWTH.perPoint, { hp: 8, mp: 2, atk: 2, def: 2, spd: 2, foc: 2 });
  assert.deepEqual(GROWTH.capRate, { SR: 1.8, SSR: 2.0 });
});

test('levelOf: 次のレベルまで 10L+10、Lv50 で止まる', () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: 20 });
  assert.deepEqual(levelOf(19), { level: 1, into: 19, need: 20 });
  assert.deepEqual(levelOf(20), { level: 2, into: 0, need: 30 });
  assert.deepEqual(levelOf(expFor(50) - 1).level, 49);
  assert.deepEqual(levelOf(expFor(50)), { level: 50, into: 0, need: 0 });
  assert.deepEqual(levelOf(expFor(50) * 3), { level: 50, into: 0, need: 0 });
});

test('ポイント: 1レベルにつき3、Lv50 で 147 で止まる', () => {
  assert.equal(pointsTotal(0), 0);
  assert.equal(pointsTotal(20), 3);
  assert.equal(pointsTotal(expFor(50) * 3), 147);
  assert.equal(pointsLeft(own({ exp: 20 + 30, points: { hp: 2, mp: 0, atk: 1, def: 0, spd: 0, foc: 0 } })), 3);
});

test('愛情度の補正', () => {
  assert.equal(affectionMul(100), 1.1);
  assert.equal(affectionMul(90), 1.1);
  assert.equal(affectionMul(89), 1.0);
  assert.equal(affectionMul(50), 1.0);
  assert.equal(affectionMul(0), 0.7);
  assert.ok(Math.abs(affectionMul(25) - 0.85) < 1e-9);
});

test('上限: 基本値 × 倍率(SR 1.8 / SSR 2.0)', () => {
  assert.equal(capOf('p1-sr', 'atk'), 126);    // 70 × 1.8
  assert.equal(capOf('p1-ssr', 'atk'), 230);   // 115 × 2.0
});

test('statsOf: 振り・覚醒・愛情度が掛かる', () => {
  // 愛情度 50 (×1.0)、振り atk 5 → 70+10=80、覚醒 2 → ×1.08 = 86.4 → 86
  const s = statsOf('p1-sr', own({ exp: expFor(50), affection: 50, awaken: 2, points: { hp: 1, mp: 0, atk: 5, def: 0, spd: 0, foc: 0 } }));
  assert.equal(s.atk, 86);
  assert.equal(s.hp, Math.round(348 * 1.08));
  // 愛情度 100 は ×1.1
  assert.equal(statsOf('p1-sr', own()).atk, 77);
  // 愛情度 0 は ×0.7
  assert.equal(statsOf('p1-sr', own({ affection: 0 })).atk, 49);
  // 上限で止まる
  assert.equal(statsOf('p1-sr', own({ exp: expFor(50), affection: 50, points: { hp: 0, mp: 0, atk: 100, def: 0, spd: 0, foc: 0 } })).atk, 126);
});

test('訓練: 経験値 +100、愛情度 −3(0 未満にならない)', () => {
  let s = withChar();
  s = train(s, 'p1-sr');
  assert.equal(s.roster['p1-sr'].exp, 100);
  assert.equal(s.roster['p1-sr'].affection, 97);
  s = train(withChar({ affection: 2 }), 'p1-sr');
  assert.equal(s.roster['p1-sr'].affection, 0);
  const none = withChar();
  assert.equal(train(none, 'p2-sr'), none);
});

test('訓練は Lv50 でも押せるが、レベルとポイントは増えない', () => {
  const s = train(withChar({ exp: expFor(50) }), 'p1-sr');
  assert.equal(levelOf(s.roster['p1-sr'].exp).level, 50);
  assert.equal(pointsTotal(s.roster['p1-sr'].exp), 147);
});

test('飴: 愛情度 +1、飴が減る。飴0個・愛情度100では何も変わらない', () => {
  const s = feedCandy(withChar({ affection: 60 }, { candy: 2 }), 'p1-sr');
  assert.equal(s.roster['p1-sr'].affection, 61);
  assert.equal(s.candy, 1);
  const empty = withChar({ affection: 60 }, { candy: 0 });
  assert.equal(feedCandy(empty, 'p1-sr'), empty);
  const full = withChar({ affection: 100 }, { candy: 5 });
  assert.equal(feedCandy(full, 'p1-sr'), full);
  assert.equal(feedCandy(full, 'p2-sr'), full);
});

test('振り: 残りポイント・上限・0 未満の外には振れない', () => {
  let s = withChar({ exp: 20 });   // Lv2 → 3 ポイント
  s = assign(s, 'p1-sr', 'atk', 1);
  s = assign(s, 'p1-sr', 'atk', 1);
  s = assign(s, 'p1-sr', 'hp', 1);
  assert.deepEqual(s.roster['p1-sr'].points, { hp: 1, mp: 0, atk: 2, def: 0, spd: 0, foc: 0 });
  assert.equal(assign(s, 'p1-sr', 'def', 1), s);      // 残り 0
  const back = assign(s, 'p1-sr', 'atk', -1);
  assert.equal(back.roster['p1-sr'].points.atk, 1);
  assert.equal(assign(back, 'p1-sr', 'mp', -1), back);  // 0 未満
  assert.equal(assign(back, 'p1-sr', 'gauge', 1), back);  // 対象外
  assert.equal(assign(back, 'p1-sr', 'atk', 5), back);   // ±1 だけ
  // 上限: atk 70 → 126 なので 28 ポイントまで
  let big = withChar({ exp: expFor(50), affection: 50 });
  for (let i = 0; i < 40; i++) big = assign(big, 'p1-sr', 'atk', 1);
  assert.equal(big.roster['p1-sr'].points.atk, 28);
});

test('振り直し: 全部未振りに戻る', () => {
  const s = resetPoints(withChar({ exp: 50, points: { hp: 3, mp: 0, atk: 3, def: 0, spd: 0, foc: 0 } }), 'p1-sr');
  assert.deepEqual(s.roster['p1-sr'].points, { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 });
  assert.equal(pointsLeft(s.roster['p1-sr']), 6);
});

test('セーブの points は正規化される(無い・負・小数・文字列)', () => {
  const s = normalize({ v: 1, roster: { 'nakata-sr': {}, 'ogata-sr': { points: { hp: -1, atk: 2.5, def: 'x', spd: 3 } } } });
  assert.deepEqual(s.roster['nakata-sr'].points, { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 });
  assert.deepEqual(s.roster['ogata-sr'].points, { hp: 0, mp: 0, atk: 0, def: 0, spd: 3, foc: 0 });
});

test('振れる数を超えて保存されたポイントは使わない(未振り扱い)', () => {
  const over = own({ affection: 50, points: { hp: 5, mp: 0, atk: 1000, def: 0, spd: 0, foc: 0 } });
  assert.ok(pointsLeft(over) < 0);
  assert.deepEqual(statsOf('p1-sr', over), statsOf('p1-sr', own({ affection: 50 })));
  // 振り直せば普通に使える
  const s = resetPoints(withChar({ points: over.points }), 'p1-sr');
  assert.equal(pointsLeft(s.roster['p1-sr']), 0);
});
