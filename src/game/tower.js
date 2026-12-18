import { TOWER } from '../data/tower.js';
import { DEEP } from '../data/deep.js';
import { CHARACTERS, regularIds } from '../data/characters.js';
import { makeRng } from '../battle/rng.js';
import { autoOwn, buildCpuTeam, HARD_BAND } from './cpu.js';
import { powerOf } from './power.js';
import { applyOutcome } from './outcome.js';
import { hardRule } from './hard.js';

function averageTeam(rank, awaken) {
  const ids = regularIds().filter(id => CHARACTERS[id].rank === rank);
  return 3 * ids.reduce((sum, id) => sum + powerOf(id, autoOwn(id, 50, awaken)), 0) / ids.length;
}

let bounds;
export function floorOf(n) {
  const { floors, bossEvery, deepFrom, rewards } = TOWER;
  bounds ??= [averageTeam('SR', 0), averageTeam('SSR', 5)];
  const [low, high] = bounds;
  const power = Math.round(low * (high / low) ** ((n - 1) / (floors - 1)));
  const boss = n % bossEvery === 0;
  const deep = {};
  for (const [kind, { R, SSR }] of Object.entries(DEEP.kinds)) {
    const base = R + (SSR - R) * (n - deepFrom) / (floors - deepFrom);
    deep[kind] = n < deepFrom ? 0 : Number(Math.min(SSR * 2, base * (boss ? 1.5 : 1)).toFixed(6));
  }
  return { n, power, boss, rule: TOWER.rules[n] ?? null, band: boss ? HARD_BAND : null, deep,
    reward: { drops: boss ? rewards.bossDrops : rewards.drops, stones: rewards.stones } };
}

export function buildTowerTeam(n) {
  const { power, band, deep } = floorOf(n);
  // 通常階とボスで種を分ける。1階と30階の相手は自動対戦で調整。
  const team = buildCpuTeam(power, makeRng(band ? n : 3000 + n), { band });
  return n < TOWER.deepFrom ? team : team.map(f => ({ ...f, deep: { ...deep } }));
}

const valid = n => Number.isInteger(n) && n >= 1 && n <= TOWER.floors;

export function normalizeTower(raw) {
  const cleared = Array.isArray(raw?.cleared) ? [...new Set(raw.cleared.filter(valid))] : [];
  return { best: Math.max(0, ...cleared), cleared };
}

export const canChallenge = (save, n) => valid(n) && n <= (save.tower?.best ?? 0) + 1;

export function towerProblem(save, n, ids) {
  if (ids?.length !== 3) return '編成が必要です';
  if (!canChallenge(save, n)) return 'まだ挑めません';
  const rule = TOWER.rules[n];
  return rule ? hardRule(rule).check(save, ids) : '';
}

export function finishTowerMatch(save, matchId, n, winner, alive = 0) {
  const pending = save.pendingMatch;
  if (pending?.mode !== 'tower' || pending.id !== matchId) return null;
  const r = applyOutcome(save, { ids: pending.ids, winner, mySide: 'A', alive, stoneMult: 0 });
  return settleTower(r.save, n, winner === 'A');
}

export function settleTower(save, n, won) {
  const tower = normalizeTower(save.tower);
  if (!won || !canChallenge({ tower }, n) || tower.cleared.includes(n)) {
    return { save, first: false, drops: 0, stones: 0 };
  }
  const { drops, stones } = floorOf(n).reward;
  const next = { best: Math.max(n, tower.best), cleared: [...tower.cleared, n] };
  return { save: { ...save, tower: next, drops: save.drops + drops, stones: save.stones + stones },
    first: true, drops, stones };
}
