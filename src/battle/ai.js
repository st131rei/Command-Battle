import { aliveUnits, enemySide, skillsOf, canUseSkill } from './state.js';

// CPU の技選び(練習の相手・自動対戦): 必殺技が撃てれば撃つ。それ以外は使える技からランダム、対象もランダム
export function cpuCommands(state, side, rng) {
  const cmds = {};
  for (const u of aliveUnits(state, side)) {
    const usable = [0, 1, 2].filter(k => canUseSkill(u, k));
    const i = canUseSkill(u, 3) ? 3 : usable[Math.floor(rng() * usable.length)] ?? 0;
    const sk = skillsOf(u)[i];
    const pool = sk.target === 'enemy' ? aliveUnits(state, enemySide(side)) : sk.target === 'ally' ? aliveUnits(state, side) : [];
    cmds[u.id] = { skill: i, target: pool.length ? pool[Math.floor(rng() * pool.length)].id : null };
  }
  return cmds;
}
