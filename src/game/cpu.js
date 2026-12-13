import { CHARACTERS } from '../data/characters.js';
import { GROWTH, STAT_KEYS, expAt, statsOf, capOf, levelOf } from './growth.js';
import { powerOf } from './power.js';
import { META_TEAMS } from '../data/meta-teams.js';

// CPU戦: Lv1〜10。Lv が上がるほど相手は賢く(smart)、チームの戦闘力が自分より高くなる(gap: 相手の合計 − 自分の合計)。
// meta の確率で「強い組み合わせ」の上位 top 組(src/data/meta-teams.js)から3人を選ぶ。外れたらランダムな3人
// gap は scripts/cpu-calibrate.mjs で「賢く動く自分」の勝率が target になるよう測った値(2026-12-13、700試合×Lv。強い組み合わせは同じ戦闘力でも強いので、gap がマイナスでも手ごわい)
export const CPU_MAX = 10;
export const CPU_LEVELS = [
  // target は賢く動く自分の勝率の目安(Lv6 から五分を切る)
  { smart: 0, gap: -220, target: 0.95, meta: 0, top: 0 },
  { smart: 0.2, gap: -180, target: 0.9, meta: 0, top: 0 },
  { smart: 0.4, gap: -160, target: 0.85, meta: 0, top: 0 },
  { smart: 0.6, gap: -140, target: 0.75, meta: 0.3, top: 150 },
  { smart: 0.8, gap: -160, target: 0.62, meta: 0.6, top: 100 },
  { smart: 1, gap: -160, target: 0.45, meta: 1, top: 60 },
  { smart: 1, gap: -120, target: 0.35, meta: 1, top: 30 },
  { smart: 1, gap: -70, target: 0.25, meta: 1, top: 15 },
  { smart: 1, gap: 100, target: 0.16, meta: 1, top: 8 },
  { smart: 1, gap: 220, target: 0.08, meta: 1, top: 4 },
];
// CPU戦で勝ったときの石の倍率: Lv1 ×0.5 〜 Lv4 ×1 〜 Lv10 ×2(易しい Lv で集めるより、強い相手に勝つほうが得)
export const cpuStoneMult = n => Math.round((0.5 + (Math.min(CPU_MAX, Math.max(1, n)) - 1) / 6) * 100) / 100;
export const cpuLevel = n => CPU_LEVELS[Math.min(CPU_MAX, Math.max(1, Math.round(n) || 1)) - 1];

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
  const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);
  const t = [], fr = new Set();
  while (t.length < 3) {
    const id = ids[Math.floor(rng() * ids.length)];
    if (fr.has(CHARACTERS[id].friend)) continue;
    fr.add(CHARACTERS[id].friend); t.push(id);
  }
  return t;
}

// 相手チーム: 合計の戦闘力が target に近い3人(同じ友人なし)。Fighter の形で返す
// meta / top: 強い組み合わせから選ぶ確率と、上位何組から選ぶか
export function buildCpuTeam(target, rng, { meta = 0, top = 0 } = {}) {
  let team = null, lo = 0, hi = 0;
  let fallback = null;
  const useMeta = top > 0 && META_TEAMS.length > 0 && rng() < meta;
  const pool = useMeta ? META_TEAMS.slice(0, top).map(m => m.team) : null;
  for (let tries = 0; tries < 60; tries++) {
    const t = pool ? pool[Math.floor(rng() * pool.length)] : pickTeam(rng);
    const a = t.reduce((s, id) => s + minPower(id), 0), b = t.reduce((s, id) => s + maxPower(id), 0);
    if (a <= target && target <= b) { team = t; lo = a; hi = b; break; }
    const miss = target < a ? a - target : target - b;
    if (!fallback || miss < fallback.miss) fallback = { t, a, b, miss };
  }
  // 強い組み合わせでは戦闘力を合わせられない(相手が弱すぎる)ときは、ランダムな3人で合わせる
  if (!team && pool) return buildCpuTeam(target, rng);
  if (!team) ({ t: team, a: lo, b: hi } = fallback);
  // 3人とも同じ割合だけ育てて合計を合わせる
  const mins = team.map(minPower), maxs = team.map(maxPower);
  const f = hi > lo ? Math.min(1, Math.max(0, (target - lo) / (hi - lo))) : 0;
  return team.map((id, i) => {
    const own = closestOwn(id, mins[i] + f * (maxs[i] - mins[i]));
    return { charId: id, stats: statsOf(id, own), level: levelOf(own.exp).level };
  });
}

