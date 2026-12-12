import { CHARACTERS } from '../data/characters.js';

// 育成の計算(DOM に触れない)。数値を直すときは GROWTH だけ触る
export const GROWTH = {
  expPerTraining: 100,
  expToNext: level => 10 * level + 10,
  maxLevel: 50,
  pointsPerLevel: 3,
  perPoint: { hp: 8, mp: 2, atk: 2, def: 2, spd: 2, foc: 2 },
  capRate: { SR: 1.8, SSR: 2.0 },
  awakenBonus: 0.04,
  trainAffection: -3,
  candyAffection: 1,
  affectionHigh: 90, affectionHighMul: 1.1,
  affectionLow: 50, affectionLowMin: 0.7,
};
export const STAT_KEYS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];

export function levelOf(exp) {
  let level = 1, rest = exp;
  while (level < GROWTH.maxLevel && rest >= GROWTH.expToNext(level)) { rest -= GROWTH.expToNext(level); level++; }
  if (level >= GROWTH.maxLevel) return { level: GROWTH.maxLevel, into: 0, need: 0 };
  return { level, into: rest, need: GROWTH.expToNext(level) };
}

export const pointsTotal = exp => (levelOf(exp).level - 1) * GROWTH.pointsPerLevel;
const spent = own => STAT_KEYS.reduce((a, k) => a + (own.points?.[k] || 0), 0);
export const pointsLeft = own => pointsTotal(own.exp) - spent(own);

export function affectionMul(a) {
  if (a >= GROWTH.affectionHigh) return GROWTH.affectionHighMul;
  if (a >= GROWTH.affectionLow) return 1;
  const lo = GROWTH.affectionLowMin;
  return lo + (1 - lo) * (a / GROWTH.affectionLow);
}

export function capOf(charId, stat) {
  const c = CHARACTERS[charId];
  return c.cap?.[stat] ?? Math.round(c.base[stat] * GROWTH.capRate[c.rank]);
}

// 振る前の値(上限で止める)
const rawStat = (charId, own, k) =>
  Math.min(capOf(charId, k), CHARACTERS[charId].base[k] + (own.points?.[k] || 0) * GROWTH.perPoint[k]);

export function statsOf(charId, own) {
  // 振れる数を超えて保存されている(読み込んだデータ・数値の調整後)なら未振り扱い。振り直せば戻る
  if (pointsLeft(own) < 0) own = { ...own, points: {} };
  const mul = (1 + GROWTH.awakenBonus * (own.awaken || 0)) * affectionMul(own.affection ?? 100);
  const out = {};
  for (const k of STAT_KEYS) out[k] = Math.round(rawStat(charId, own, k) * mul);
  return out;
}

const update = (save, id, fn) => {
  const own = save.roster[id];
  if (!own || !Object.hasOwn(CHARACTERS, id)) return save;
  const next = fn(own);
  return next === own ? save : { ...save, roster: { ...save.roster, [id]: next } };
};

export const train = (save, id) => update(save, id, own => ({
  ...own,
  exp: own.exp + GROWTH.expPerTraining,
  affection: Math.max(0, own.affection + GROWTH.trainAffection),
}));

export function feedCandy(save, id) {
  if (save.candy <= 0) return save;
  const next = update(save, id, own => (own.affection >= 100 ? own : { ...own, affection: Math.min(100, own.affection + GROWTH.candyAffection) }));
  return next === save ? save : { ...next, candy: save.candy - 1 };
}

export const assign = (save, id, stat, delta) => update(save, id, own => {
  if (!STAT_KEYS.includes(stat) || (delta !== 1 && delta !== -1)) return own;
  const cur = own.points?.[stat] || 0;
  if (delta === -1 && cur <= 0) return own;
  if (delta === 1) {
    if (pointsLeft(own) <= 0) return own;
    if (rawStat(id, own, stat) >= capOf(id, stat)) return own;
  }
  return { ...own, points: { ...zeroPoints(), ...own.points, [stat]: cur + delta } };
});

export const zeroPoints = () => Object.fromEntries(STAT_KEYS.map(k => [k, 0]));
export const resetPoints = (save, id) => update(save, id, own => ({ ...own, points: zeroPoints() }));
