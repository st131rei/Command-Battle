import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEEP } from '../src/data/deep.js';
import { deepOf, isSpecial, rollTile, deepStatPcts, deepEffects, unlockTile, rerollTile, rerollUntil, DEEP_MAX_PCT } from '../src/game/deep.js';
import { statsOf, STAT_KEYS, maxStatsOf, maxStatsWithDeep } from '../src/game/growth.js';
import { newSave, normalize } from '../src/game/save.js';

const own = (o = {}) => ({ awaken: 0, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 }, ...o });
const withChar = (o = {}, extra = {}) => ({ ...newSave(), ...extra, roster: { 'p1-sr': own(o) } });
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };
const ID = 'p1-sr';

test('rollTile: R 65% / SR 25% / SSR 10% の境目、普通のマスも特別なマスも種類が付く', () => {
  assert.deepEqual(rollTile(seq(0.0, 0), 0), { rank: 'R', stat: 'hp' });
  assert.deepEqual(rollTile(seq(0.649, 0), 0), { rank: 'R', stat: 'hp' });
  assert.deepEqual(rollTile(seq(0.65, 0), 0), { rank: 'SR', stat: 'hp' });
  assert.deepEqual(rollTile(seq(0.899, 0), 3), { rank: 'SR', stat: 'hp' });
  assert.deepEqual(rollTile(seq(0.9, 0.999), 7), { rank: 'SSR', stat: 'foc' });
  const kinds = Object.keys(DEEP.kinds);
  assert.deepEqual(rollTile(seq(0.95, 0), 8), { rank: 'SSR', kind: kinds[0] });
  assert.deepEqual(rollTile(seq(0.1, 0.999), 9), { rank: 'R', kind: kinds[kinds.length - 1] });
  assert.equal(isSpecial(8), true); assert.equal(isSpecial(7), false);
});

test('deepOf: 壊れたデータは未解放にする', () => {
  assert.equal(deepOf(own()).length, 10);
  assert.ok(deepOf(own()).every(t => t === null));
  const d = deepOf(own({ deep: [{ rank: 'SSR', stat: 'foc' }, { rank: 'X' }, 5, { rank: 'SR', kind: 'dmgUp' }, null, null, null, null, { rank: 'SR' }, { rank: 'R', kind: 'nope' }, { rank: 'R' }] }));
  assert.equal(d.length, 10);
  assert.deepEqual(d[0], { rank: 'SSR', stat: 'foc' });
  assert.equal(d[1], null); assert.equal(d[2], null);
  assert.equal(d[3], null);
  assert.equal(d[8], null);   // 特別なマスに種類が無い
  assert.equal(d[9], null);   // 知らない種類
  assert.equal(deepOf(own({ deep: 'x' })).length, 10);
});

test('deepStatPcts / deepEffects: 合計', () => {
  const o = own({ deep: [{ rank: 'SSR', stat: 'foc' }, { rank: 'SR', stat: 'foc' }, { rank: 'R', stat: 'atk' }, null, null, null, null, null, { rank: 'SSR', kind: 'dmgUp' }, { rank: 'R', kind: 'dmgUp' }] });
  assert.deepEqual(deepStatPcts(o), { hp: 0, mp: 0, atk: 0.02, def: 0, spd: 0, foc: 0.10 });
  const e = deepEffects(o);
  assert.ok(Math.abs(e.dmgUp - 0.11) < 1e-9);
  assert.equal(e.crit, 0);
  assert.deepEqual(deepEffects(own()), { dmgUp: 0, dmgDown: 0, crit: 0, mpStart: 0, gauge: 0 });
  assert.ok(Math.abs(DEEP_MAX_PCT - 0.48) < 1e-9);
});

test('unlockTile: 雫を使って解放する。足りない・解放済みなら何もしない', () => {
  const s = withChar({}, { drops: 4 });
  const a = unlockTile(s, ID, 0, seq(0.95));
  assert.equal(a.drops, 3);
  assert.deepEqual(a.roster[ID].deep[0], { rank: 'SSR', stat: 'foc' });
  assert.equal(unlockTile(a, ID, 0, seq(0)), a);           // 解放済み
  const b = unlockTile(a, ID, 8, seq(0.1, 0));             // 特別は 3
  assert.equal(b.drops, 0);
  assert.equal(b.roster[ID].deep[8].rank, 'R');
  assert.equal(unlockTile(b, ID, 1, seq(0)), b);           // 雫なし
  assert.equal(unlockTile(withChar({}, { drops: 9 }), ID, 10, seq(0)).drops, 9);   // 範囲外
  assert.equal(unlockTile(withChar({}, { drops: 9 }), 'nope', 0, seq(0)).drops, 9);
});

test('rerollTile: 飴 200(特別は 300)で引き直す', () => {
  const s = unlockTile(withChar({}, { drops: 4, candy: 500 }), ID, 0, seq(0));
  const a = rerollTile(s, ID, 0, seq(0.95));
  assert.equal(a.candy, 300);
  assert.equal(a.roster[ID].deep[0].rank, 'SSR');
  assert.equal(rerollTile(a, ID, 1, seq(0)), a);   // 未解放
  const b = unlockTile(a, ID, 8, seq(0, 0));
  const c = rerollTile(b, ID, 8, seq(0.95, 0));
  assert.equal(c.candy, 0);
  assert.equal(rerollTile(c, ID, 8, seq(0.95, 0)), c);   // 飴なし
});

test('rerollUntil: 条件(レアリティ かつ 種類)に合ったら止まる・飴が尽きたら止まる・最大回数で止まる', () => {
  const base = unlockTile(withChar({}, { drops: 4, candy: 2000 }), ID, 0, seq(0));
  const r1 = rerollUntil(base, ID, 0, seq(0.1, 0, 0.7, 0, 0.95, 0.95), { ranks: ['SSR'], kinds: [], max: 10 });
  assert.equal(r1.tries, 3); assert.equal(r1.hit, true); assert.equal(r1.save.candy, 1400);
  const r2 = rerollUntil(base, ID, 0, seq(0.1), { ranks: ['SSR'], kinds: [], max: 4 });
  assert.equal(r2.tries, 4); assert.equal(r2.hit, false); assert.equal(r2.save.candy, 1200);
  const poor = { ...base, candy: 450 };
  const r3 = rerollUntil(poor, ID, 0, seq(0.1), { ranks: ['SSR'], kinds: [], max: 99 });
  assert.equal(r3.tries, 2); assert.equal(r3.save.candy, 50);
  // 特別なマス: SSR かつ 会心率アップ だけで止まる
  const sp = unlockTile({ ...base, drops: 3 }, ID, 8, seq(0, 0));
  const kinds = Object.keys(DEEP.kinds), ci = kinds.indexOf('crit');
  const pick = i => (i + 0.5) / kinds.length;
  const r4 = rerollUntil(sp, ID, 8, seq(0.95, pick(0), 0.95, pick(ci)), { ranks: ['SSR'], kinds: ['crit'], max: 10 });
  assert.equal(r4.tries, 2); assert.deepEqual(r4.save.roster[ID].deep[8], { rank: 'SSR', kind: 'crit' });
  assert.equal(rerollUntil(base, ID, 0, seq(0), { ranks: [], kinds: [], max: 0 }).tries, 0);
});

test('statsOf: 深層の%が覚醒と同じく掛かる。maxStatsWithDeep は深層ぶん大きい', () => {
  const all = Array.from({ length: 8 }, () => ({ rank: 'SSR', stat: 'foc' }));
  const a = statsOf(ID, own()), b = statsOf(ID, own({ deep: all }));
  for (const k of STAT_KEYS) assert.equal(b[k], k === 'foc' ? Math.round(a[k] * 1.48) : a[k], k);
  const m = maxStatsOf(ID), md = maxStatsWithDeep(ID);
  for (const k of STAT_KEYS) assert.ok(md[k] > m[k], k);
});

test('セーブ: 雫は 0 から・壊れた値は 0、深層は読み直しても残る', () => {
  assert.equal(newSave().drops, 0);
  assert.equal(normalize({ ...newSave(), drops: -3 }).drops, 0);
  assert.equal(normalize({ ...newSave(), drops: 'x' }).drops, 0);
  const R = 'nakata-sr', real = { ...newSave(), drops: 1, roster: { [R]: own() } };
  const s = unlockTile(real, R, 2, seq(0.95));
  const n = normalize(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(n.roster[R].deep[2], { rank: 'SSR', stat: 'foc' });
  assert.equal('deep' in normalize(real).roster[R], false);   // 未解放だけなら項目を作らない
  assert.deepEqual(normalize({ ...real, roster: { [R]: own({ deep: [{ rank: 'zz' }] }) } }).roster[R].deep, undefined);
});

test('rerollUntil: 普通のマスはランクとステータスが両方合うまで引く', () => {
  const base = unlockTile(withChar({}, { drops: 1, candy: 600 }), ID, 0, seq(0));
  const cond = { ranks: ['SSR'], stats: ['foc'], max: 3 };
  const result = rerollUntil(base, ID, 0, seq(0.95, 0, 0, 0.999, 0.95, 0.999), cond);
  assert.equal(result.tries, 3);
  assert.equal(result.hit, true);
  assert.deepEqual(result.save.roster[ID].deep[0], { rank: 'SSR', stat: 'foc' });
  assert.equal(rerollUntil(base, ID, 0, seq(0.95, 0), { ...cond, stats: [] }).tries, 1);
});

test('セーブ: 旧形式の普通のマスだけ解放費を一度返す', () => {
  const deep = Array(10).fill(null);
  deep[0] = { rank: 'SR' };
  deep[1] = { rank: 'SSR', stat: 'atk' };
  deep[2] = { rank: 'X' };
  deep[7] = { rank: 'R', stat: 'unknown' };
  deep[8] = { rank: 'SR', kind: 'crit' };
  const n = normalize({ ...newSave(), drops: 3, roster: { 'nakata-sr': own({ deep }) } });
  assert.equal(n.drops, 3 + DEEP.cost.normal.unlock);   // 旧形式は { rank } だけ(ステータスの無いもの)
  // 知らないステータス(新しい版のマス)は返さずにそのまま残す(2026-12-27)
  assert.deepEqual(n.roster['nakata-sr'].deep, [null, deep[1], null, null, null, null, null, deep[7], deep[8], null]);
  assert.equal(normalize(n).drops, n.drops);
});

test('新しい版の普通のマス(知らないステータス)は、古い版で読んでも書いても消えない', () => {
  const R = 'nakata-sr';
  const deep = Array(10).fill(null);
  deep[3] = { rank: 'SSR', stat: 'newstat' };
  deep[9] = { rank: 'SR', kind: 'crit' };
  const s = normalize({ ...newSave(), drops: 5, candy: 1000, roster: { [R]: own({ deep }) } });
  assert.equal(s.drops, 5);
  assert.deepEqual(s.roster[R].deep, deep);
  // 計算では効果なし
  assert.equal(deepOf(s.roster[R])[3], null);
  assert.deepEqual(deepStatPcts(s.roster[R]), { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 });
  // ほかのマスを解放しても残る。そのマス自体は解放し直せない
  const u = unlockTile(s, R, 0, seq(0.95));
  assert.equal(u.drops, 4);
  assert.deepEqual(u.roster[R].deep[3], deep[3]);
  assert.deepEqual(u.roster[R].deep[9], deep[9]);
  assert.equal(unlockTile(s, R, 3, seq(0)), s);
  assert.equal(rerollTile(s, R, 3, seq(0)), s);
});
