import { CHARACTERS, regularIds } from '../data/characters.js';
import { GROWTH, STAT_KEYS, expAt, statsOf, capOf, levelOf } from './growth.js';
import { powerOf } from './power.js';
import { META_TEAMS } from '../data/meta-teams.js';

// 相手の戦闘力は Lv ごとに固定(2026-12-18)。自分に合わせるのをやめ、育てるほど高い Lv に勝てるように。
// 根拠は docs/superpowers/specs/2026-12-18-cpu-fixed-power-design.md と scripts/cpu-calibrate.mjs
// smart は技選びの賢さ、band は強い組み合わせの順位の範囲
export const CPU_MAX = 10;
export const CPU_LEVELS = [
  { smart: 0, power: 2600, band: [0.75, 1] },
  { smart: 0.15, power: 2750, band: [0.6, 0.9] },
  { smart: 0.3, power: 2900, band: [0.45, 0.8] },
  { smart: 0.45, power: 3050, band: [0.35, 0.65] },
  { smart: 0.6, power: 3450, band: [0.25, 0.5] },
  { smart: 0.75, power: 3550, band: [0.15, 0.35] },
  { smart: 0.9, power: 3700, band: [0.07, 0.22] },
  { smart: 1, power: 4150, band: [0.03, 0.12] },
  { smart: 1, power: 4450, band: [0.01, 0.06] },
  { smart: 1, power: 5100, band: [0, 0.02] },
];
// 裏モード: 上位の強い組み合わせから
export const HARD_BAND = [0, 0.045];
// 裏モードの範囲: その Lv の範囲より弱くはしない(Lv10 の裏が通常の Lv10 より弱い組み合わせから選ばないように)
export const hardBand = band => [Math.min(HARD_BAND[0], band[0]), Math.min(HARD_BAND[1], band[1])];
// CPU戦で勝ったときの石の倍率: Lv1 ×0.5 〜 Lv4 ×1 〜 Lv10 ×2(易しい Lv で集めるより、強い相手に勝つほうが得)
export const cpuStoneMult = n => Math.round((0.5 + (Math.min(CPU_MAX, Math.max(1, n)) - 1) / 6) * 100) / 100;
export const cpuLevel = n => CPU_LEVELS[Math.min(CPU_MAX, Math.max(1, Math.round(n) || 1)) - 1];

// 格下の相手には戦闘力の比に応じて星片を減らす
export const UNDER_FULL = 0.85;
export const UNDER_FLOOR = 0.6;
export const UNDER_MIN = 0.2;
export const cpuUnderMult = (level, myPower) => {
  if (!Number.isFinite(myPower) || myPower <= 0) return 1;
  const r = cpuLevel(level).power / myPower;
  if (r >= UNDER_FULL) return 1;
  if (r <= UNDER_FLOOR) return UNDER_MIN;
  const mult = UNDER_MIN + (r - UNDER_FLOOR) / (UNDER_FULL - UNDER_FLOOR) * (1 - UNDER_MIN);
  return Math.round(mult * 100) / 100;
};

// 振り方の重み(攻撃と HP を多めに)。上限まで来たら次へ
const BUILD = { atk: 4, hp: 3, foc: 2, def: 2, spd: 1, mp: 0 };
export function autoOwn(charId, level, awaken = 0) {
  const own = { exp: expAt(level), awaken, points: Object.fromEntries(STAT_KEYS.map(k => [k, 0])) };
  let left = (level - 1) * GROWTH.pointsPerLevel;
  const base = CHARACTERS[charId].base;
  const room = k => capOf(charId, k) - (base[k] + own.points[k] * GROWTH.perPoint[k]) >= GROWTH.perPoint[k];
  const order = STAT_KEYS.flatMap(k => Array(BUILD[k]).fill(k));
  while (left > 0) {
    let used = false;
    for (const k of order) {
      if (left <= 0) break;
      if (room(k)) { own.points[k]++; left--; used = true; }
    }
    if (!used) break;
  }
  return own;
}

const minPower = id => powerOf(id, autoOwn(id, 1, 0));
const maxPower = id => powerOf(id, autoOwn(id, GROWTH.maxLevel, 5));

// 戦闘力が want に一番近い育て方(Lv と覚醒)
function closestOwn(id, want) {
  let best = null, bestD = Infinity;
  for (let aw = 0; aw <= 5; aw++) {
    for (let lv = 1; lv <= GROWTH.maxLevel; lv++) {
      const own = autoOwn(id, lv, aw);
      const d = Math.abs(powerOf(id, own) - want);
      if (d < bestD) { bestD = d; best = own; }
    }
    if (bestD < 5) break;   // 覚醒は少ないほうを選ぶ
  }
  return best;
}

function pickTeam(rng) {
  const ids = regularIds();   // 限定キャラは CPU のランダムな相手に出さない(強さの目安を測り直さないため。2026-12-16)
  const t = [], fr = new Set();
  while (t.length < 3) {
    const id = ids[Math.floor(rng() * ids.length)];
    if (fr.has(CHARACTERS[id].friend)) continue;
    fr.add(CHARACTERS[id].friend); t.push(id);
  }
  return t;
}

// 相手チーム: 合計の戦闘力が target に近い3人(同じ友人なし)。Fighter の形で返す
// band: 強い組み合わせの順位のどの範囲(上から何割目〜何割目)から選ぶか。無ければランダムな3人
export function bandPool(band) {
  if (!band || !META_TEAMS.length) return null;
  const n = META_TEAMS.length, a = Math.floor(band[0] * n), b = Math.max(a + 1, Math.ceil(band[1] * n));
  return META_TEAMS.slice(a, b).map(m => m.team);
}
// avoid: この3人とまったく同じ組は選ばない(自分のミラー。2027-01-01 ユーザー指示)
const sameTeam = (a, b) => !!b && a.length === b.length && a.every(id => b.includes(id));
export function buildCpuTeam(target, rng, { band = null, avoid = null } = {}) {
  let team = null, lo = 0, hi = 0;
  let fallback = null;
  const all = bandPool(band), rest = all?.filter(t => !sameTeam(t, avoid));
  const pool = rest?.length ? rest : all;
  for (let tries = 0; tries < 60; tries++) {
    const t = pool ? pool[Math.floor(rng() * pool.length)] : pickTeam(rng);
    if (!pool && sameTeam(t, avoid)) continue;
    const a = t.reduce((s, id) => s + minPower(id), 0), b = t.reduce((s, id) => s + maxPower(id), 0);
    if (a <= target && target <= b) { team = t; lo = a; hi = b; break; }
    const miss = target < a ? a - target : target - b;
    if (!fallback || miss < fallback.miss) fallback = { t, a, b, miss };
  }
  // 範囲の中で戦闘力を合わせられないときは、範囲の中で一番近い組(Lv の強さの順を崩さないため、ほかの範囲には行かない)
  if (!team) ({ t: team, a: lo, b: hi } = fallback);
  // 3人とも同じ割合だけ育てて合計を合わせる
  const mins = team.map(minPower), maxs = team.map(maxPower);
  const f = hi > lo ? Math.min(1, Math.max(0, (target - lo) / (hi - lo))) : 0;
  return team.map((id, i) => {
    const own = closestOwn(id, mins[i] + f * (maxs[i] - mins[i]));
    return { charId: id, stats: statsOf(id, own), level: levelOf(own.exp).level };
  });
}

