// テスト用のユニットを作る。createBattle が作るユニットと同じ項目を持つ(2026-12-25: 古い形の element・status が残り、
// dots・healBlock・deep などが無かったのをそろえた。tests/helpers.test.js が項目の一致を確かめる)
export function unit(over = {}) {
  const stats = { hp: 400, mp: 50, atk: 100, def: 100, spd: 50, foc: 0, ...(over.stats || {}) };
  return {
    id: 'A0', side: 'A', charId: 'test', friend: 'test', name: 'テスト', rank: 'SR', level: 1,
    hp: stats.hp, mp: stats.mp, gauge: 0, gaugeMax: 100,
    mods: [], dots: [], healBlock: 0, caffeine: 0, guarding: false, guardMult: 1, guardWide: false, countering: false,
    trait: null, trait2: null, traitUsed: false, alive: true,
    deep: { dmgUp: 0, dmgDown: 0, crit: 0, mpStart: 0, gauge: 0 },
    ...over, stats,
  };
}

// 決まった列を返す rng。使い切ったら最後の値を返し続ける
export function seq(...xs) {
  let i = 0;
  return () => xs[Math.min(i++, xs.length - 1)];
}

import { CHARACTERS } from '../src/data/characters.js';
import { createBattle } from '../src/battle/state.js';

// spec: [{ charId?, stats? }] を3つずつ。charId 省略時は特性の影響が少ない 'p2-sr'(毒無効のみ)
export function fighter(spec = {}) {
  const charId = spec.charId || 'p2-sr';
  return { charId, stats: { ...CHARACTERS[charId].base, ...(spec.stats || {}) } };
}
export function battle(a = [{}, {}, {}], b = [{}, {}, {}]) {
  return createBattle(a.map(fighter), b.map(fighter));
}
export const spd = n => ({ stats: { spd: n } });

// メモリの端末保存(localStorage の代わり)。init の値で始める。m は中身の Map(テストから中を見る)
export function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m };
}
// 読むのも書くのも例外を出す端末保存
export const brokenStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
