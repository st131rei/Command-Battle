import { MANAGERS } from '../data/managers.js';
import { aliveUnits, enemySide } from './state.js';
import { resolveTarget } from './commands.js';
import { effectiveStat } from './damage.js';
import { applySkill } from './effects.js';

export function normalizeManager(state, side, cmd, rng) {
  const manager = state.managers?.[side];
  if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd) || !(manager?.left > 0)) return null;
  const allies = aliveUnits(state, side);
  if (!allies.length || !aliveUnits(state, enemySide(side)).length) return null;
  const actor = allies.reduce((best, u) => effectiveStat(u, 'atk') > effectiveStat(best, 'atk') ? u : best);
  const { skill } = MANAGERS[manager.id];
  return { actor, skill, target: resolveTarget(state, actor, skill, cmd.target, rng) };
}

export function runManagers(ctx, commands) {
  for (const side of ['A', 'B']) {
    const action = normalizeManager(ctx.state, side, commands?.['M' + side], ctx.rng);
    if (!action) continue;
    const manager = ctx.state.managers[side];
    manager.left -= 1;
    ctx.events.push({ type: 'manager', side, id: manager.id, skill: action.skill.name });
    applySkill(ctx, action.actor, action.skill, action.target);
  }
}
