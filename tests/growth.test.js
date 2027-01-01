import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GROWTH, STAT_KEYS, levelOf, pointsTotal, pointsLeft, capOf, statsOf,
  feedCandy, candyToMax, assign, resetPoints,
} from '../src/game/growth.js';
import { newSave, normalize } from '../src/game/save.js';

const own = (o = {}) => ({ awaken: 0, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 }, ...o });
const withChar = (o = {}, extra = {}) => ({ ...newSave(), ...extra, roster: { 'p1-sr': own(o) } });
// 累計経験値: Lv L に到達するのに必要な合計
const expFor = L => { let t = 0; for (let l = 1; l < L; l++) t += 10 * l + 10; return t; };

test('旧配分で上限を超えても残りポイントは変わらず、振り直しで全て戻る', () => {
  const id = 'p1-sr';
  const base = statsOf(id, own());
  const points = { atk: 1 };
  for (const k of ['def', 'foc']) points[k] = Math.ceil((capOf(id, k) - base[k]) / 2);
  const save = withChar({ exp: expFor(50), points });
  const data = save.roster[id];
  assert.equal(pointsLeft(data), 147 - points.def - points.foc - 1);
  const stats = statsOf(id, data);
  assert.equal(stats.atk, base.atk + 2);
  for (const k of ['def', 'foc']) assert.equal(stats[k], capOf(id, k));
  assert.equal(pointsLeft(resetPoints(save, id).roster[id]), 147);
});

test('定数', () => {
  assert.deepEqual(STAT_KEYS, ['hp', 'mp', 'atk', 'def', 'spd', 'foc']);
  assert.equal(GROWTH.expPerCandy, 100);
  assert.equal(GROWTH.maxLevel, 50);
  assert.equal(GROWTH.pointsPerLevel, 3);
  assert.deepEqual(GROWTH.perPoint, { hp: 8, mp: 2, atk: 2, def: 3, spd: 2, foc: 4 });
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

test('上限: 基本値 × 倍率(SR 1.8 / SSR 2.0)', () => {
  assert.equal(capOf('p1-sr', 'atk'), 126);    // 70 × 1.8
  assert.equal(capOf('p1-ssr', 'atk'), 230);   // 115 × 2.0
});

test('statsOf: 振りと覚醒が掛かる(愛情度はない)', () => {
  // 振り atk 5 → 70+10=80、覚醒 2 → ×1.13 = 90.4 → 90
  const s = statsOf('p1-sr', own({ exp: expFor(50), awaken: 2, points: { hp: 1, mp: 0, atk: 5, def: 0, spd: 0, foc: 0 } }));
  assert.equal(s.atk, 90);
  assert.equal(s.hp, Math.round(348 * 1.13));
  assert.equal(statsOf('p1-sr', own()).atk, 70);
  // 古いセーブの愛情度が残っていても効かない
  assert.equal(statsOf('p1-sr', own({ affection: 0 })).atk, 70);
  // 上限で止まる
  assert.equal(statsOf('p1-sr', own({ exp: expFor(50), points: { hp: 0, mp: 0, atk: 100, def: 0, spd: 0, foc: 0 } })).atk, 126);
});

test('飴: 選んだ数だけ使い、1個につき経験値 +100。飴が減る', () => {
  const s = feedCandy(withChar({}, { candy: 10 }), 'p1-sr', 3);
  assert.equal(s.roster['p1-sr'].exp, 300);
  assert.equal(s.candy, 7);
  const none = withChar({}, { candy: 10 });
  assert.equal(feedCandy(none, 'p2-sr', 1), none);      // 持っていないキャラ
  assert.equal(feedCandy(none, 'p1-sr', 0), none);      // 0個
  assert.equal(feedCandy(none, 'p1-sr', -2), none);
  assert.equal(feedCandy(none, 'p1-sr', 1.5), none);
  assert.equal(feedCandy(none, 'p1-sr', 11), none);     // 手持ちより多い
});

test('飴: Lv50 を超えては使えない(最大まで必要な数が上限)', () => {
  const near = expFor(50) - 150;
  const s = withChar({ exp: near }, { candy: 10 });
  assert.equal(candyToMax(s.roster['p1-sr']), 2);
  assert.equal(feedCandy(s, 'p1-sr', 3), s);
  const t = feedCandy(s, 'p1-sr', 2);
  assert.equal(levelOf(t.roster['p1-sr'].exp).level, 50);
  assert.equal(t.candy, 8);
  const max = withChar({ exp: expFor(50) }, { candy: 10 });
  assert.equal(candyToMax(max.roster['p1-sr']), 0);
  assert.equal(feedCandy(max, 'p1-sr', 1), max);
  assert.equal(candyToMax(own()), Math.ceil(expFor(50) / 100));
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
  let big = withChar({ exp: expFor(50) });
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
  const over = own({ points: { hp: 5, mp: 0, atk: 1000, def: 0, spd: 0, foc: 0 } });
  assert.ok(pointsLeft(over) < 0);
  assert.deepEqual(statsOf('p1-sr', over), statsOf('p1-sr', own()));
  // 振り直せば普通に使える
  const s = resetPoints(withChar({ points: over.points }), 'p1-sr');
  assert.equal(pointsLeft(s.roster['p1-sr']), 0);
});

// ---- おまかせ(2026-12-15) ----
import { autoAssign } from '../src/game/growth.js';
import { STAT_VALUE } from '../src/data/power.js';
test('autoAssign: 残りのポイントを全部振り、手で振った分は減らさない', () => {
  const s = withChar({ exp: expFor(10), points: { hp: 0, mp: 0, atk: 2, def: 0, spd: 1, foc: 0 } });
  const next = autoAssign(s, 'p1-sr');
  const o = next.roster['p1-sr'];
  assert.equal(pointsLeft(o), 0);
  assert.ok(o.points.atk >= 2 && o.points.spd >= 1);
});
test('autoAssign: 上限を超えて振らない(一番価値の高いステータスから埋める)', () => {
  const s = withChar({ exp: expFor(50) });
  const o = autoAssign(s, 'p1-sr').roster['p1-sr'];
  const best = STAT_KEYS.reduce((a, k) => (STAT_VALUE[k] * GROWTH.perPoint[k] > STAT_VALUE[a] * GROWTH.perPoint[a] ? k : a));
  assert.ok(o.points[best] > 0);
  const st = statsOf('p1-sr', { ...o, awaken: 0 });
  for (const k of STAT_KEYS) assert.ok(st[k] <= capOf('p1-sr', k), k);
});
test('autoAssign: 振るポイントが無ければ同じ save', () => {
  const s = withChar({ exp: 0 });
  assert.equal(autoAssign(s, 'p1-sr'), s);
});

test('atCap: 振った分が上限に届いたときだけ。深層解放の % では上限にならない', async () => {
  const { atCap } = await import('../src/game/growth.js');
  const { CHARACTERS } = await import('../src/data/characters.js');
  const id = 'ogata-ssr', base = CHARACTERS[id].base.def, need = Math.ceil((capOf(id, 'def') - base) / GROWTH.perPoint.def);
  const own = n => ({ exp: 999999, awaken: 4, points: { def: n }, deep: Array(10).fill({ rank: 'SSR', stat: 'def' }) });
  assert.equal(atCap(id, own(need - 1), 'def'), false);
  assert.equal(atCap(id, own(need), 'def'), true);
});
