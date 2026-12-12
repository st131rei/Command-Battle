// テスト用のユニットを作る(実行時ユニットの形。Task 1 のプランを参照)
export function unit(over = {}) {
  const stats = { hp: 400, mp: 50, atk: 100, def: 100, spd: 50, foc: 0, ...(over.stats || {}) };
  return {
    id: 'A0', side: 'A', charId: 'test', element: 'fire',
    hp: stats.hp, mp: stats.mp, gauge: 0, gaugeMax: 100,
    mods: [], status: { poison: 0 }, guarding: false, countering: false,
    traitUsed: false, alive: true,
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
