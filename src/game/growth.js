import { CHARACTERS } from '../data/characters.js';
import { STAT_VALUE } from '../data/power.js';
import { deepStatPcts, DEEP_MAX_PCT } from './deep.js';

// 育成の計算(DOM に触れない)。数値を直すときは GROWTH だけ触る
export const GROWTH = {
  expPerCandy: 100,
  expToNext: level => 10 * level + 10,
  maxLevel: 50,
  pointsPerLevel: 3,
  perPoint: { hp: 8, mp: 2, atk: 2, def: 2, spd: 2, foc: 2 },
  capRate: { SR: 1.8, SSR: 2.0 },
  awakenBonus: 0.065,   // 覚醒1段階ごとに全ステータス +6.5%(2026-12-14 0.04 から。覚醒5の SR が覚醒0の SSR に少し勝つくらい)
};
export const STAT_KEYS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];
export const STAT_NAMES = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };   // 画面に出す名前
// 理論値: Lv50・覚醒5 で、そのステータスにポイントを上限まで振ったときの値(ステータスごとの最大。全部同時には届かない)
export const maxStatsOf = charId => Object.fromEntries(STAT_KEYS.map(k => [k, Math.round(capOf(charId, k) * (1 + GROWTH.awakenBonus * 5))]));

// 深層解放も全部 SSR のときの理論値(オンラインのずる判定だけで使う。表示の理論値は maxStatsOf のまま)
export const maxStatsWithDeep = charId => Object.fromEntries(STAT_KEYS.map(k => [k, Math.round(capOf(charId, k) * (1 + GROWTH.awakenBonus * 5 + DEEP_MAX_PCT))]));

export function levelOf(exp) {
  let level = 1, rest = exp;
  while (level < GROWTH.maxLevel && rest >= GROWTH.expToNext(level)) { rest -= GROWTH.expToNext(level); level++; }
  if (level >= GROWTH.maxLevel) return { level: GROWTH.maxLevel, into: 0, need: 0 };
  return { level, into: rest, need: GROWTH.expToNext(level) };
}

export const pointsTotal = exp => (levelOf(exp).level - 1) * GROWTH.pointsPerLevel;
const spent = own => STAT_KEYS.reduce((a, k) => a + (own.points?.[k] || 0), 0);
export const pointsLeft = own => pointsTotal(own.exp) - spent(own);

// Lv L の始まりの累計経験値
export const expAt = L => {
  let total = 0;
  for (let l = 1; l < Math.min(L, GROWTH.maxLevel); l++) total += GROWTH.expToNext(l);
  return total;
};
// Lv50 までの残り経験値
export const expToMax = exp => Math.max(0, expAt(GROWTH.maxLevel) - exp);

// レベルを n 下げる(Lv1 未満にはならない)。経験値は下がったレベルの始まり。
// 振ったポイントが足りなくなったら全部振り直しに戻す
export const levelDown = (save, id, n) => update(save, id, own => {
  const L = levelOf(own.exp).level;
  if (L <= 1) return own;
  const next = { ...own, exp: expAt(Math.max(1, L - n)) };
  return pointsLeft(next) < 0 ? { ...next, points: zeroPoints() } : next;
});
// Lv50 にするのに必要な飴の数(これより多くは使えない)
export const candyToMax = own => Math.ceil(expToMax(own.exp) / GROWTH.expPerCandy);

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
  const mul = 1 + GROWTH.awakenBonus * (own.awaken || 0);
  const deep = deepStatPcts(own);
  const out = {};
  for (const k of STAT_KEYS) out[k] = Math.round(rawStat(charId, own, k) * (mul + deep[k]));
  return out;
}

const update = (save, id, fn) => {
  const own = save.roster[id];
  if (!own || !Object.hasOwn(CHARACTERS, id)) return save;
  const next = fn(own);
  return next === own ? save : { ...save, roster: { ...save.roster, [id]: next } };
};

// 飴を n 個あげる: 1個につき経験値 +expPerCandy。手持ちより多い・Lv50 を超える数は使えない(何も変えない)
export function feedCandy(save, id, n) {
  if (!Number.isInteger(n) || n <= 0 || n > save.candy) return save;
  const next = update(save, id, own => (n > candyToMax(own) ? own : { ...own, exp: own.exp + n * GROWTH.expPerCandy }));
  return next === save ? save : { ...next, candy: save.candy - n };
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

const zeroPoints = () => Object.fromEntries(STAT_KEYS.map(k => [k, 0]));
export const resetPoints = (save, id) => update(save, id, own => ({ ...own, points: zeroPoints() }));

// おまかせ(2026-12-15): 残りのポイントを1つずつ、戦闘力が一番上がるステータスに振る(上限のものは飛ばす)。手で振った分は変えない
export function autoAssign(save, id) {
  let s = save;
  for (;;) {
    const order = [...STAT_KEYS].sort((a, b) => STAT_VALUE[b] * GROWTH.perPoint[b] - STAT_VALUE[a] * GROWTH.perPoint[a]);
    const next = order.reduce((acc, k) => (acc !== s ? acc : assign(s, id, k, 1)), s);
    if (next === s) return s;
    s = next;
  }
}
