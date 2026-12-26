import { BALANCE } from '../data/balance.js';
import { skillsOf } from './state.js';

export const spotCount = unit => unit.spots?.length ?? 0;

export function addSpots(ctx, target, n) {
  const spots = target.spots ??= [];
  const { turns, max } = BALANCE.spot;
  for (let i = 0; i < n; i++) {
    if (spots.length < max) spots.push({ turns });
    else spots.reduce((a, b) => a.turns <= b.turns ? a : b).turns = turns;
  }
  ctx.events.push({ type: 'spot', unit: target.id, count: spots.length });
}

export function clearSpots(ctx, unit) {
  if (!spotCount(unit)) return;
  unit.spots = [];
  ctx.events.push({ type: 'spotClear', unit: unit.id });
}

export function defaultBan(target) {
  const skills = skillsOf(target).slice(0, 3);
  const last = skills.findIndex(s => s.name === target.lastSkill && s.name !== '通常攻撃');
  if (last >= 0) return last;
  return skills.reduce((best, s, i) => (s.mp ?? 0) > (skills[best].mp ?? 0) ? i : best, 0);
}

export function banSkill(ctx, actor, target, ban = defaultBan(target)) {
  const skill = skillsOf(target)[ban].name;
  target.ban = { skill, turns: 2 };
  ctx.events.push({ type: 'ban', unit: target.id, skill });
}
