import { BALANCE } from '../data/balance.js';
import { nativeSkills } from './state.js';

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

export function banSkill(ctx, actor, target) {
  const skill = (target.lastSkill !== '通常攻撃' && target.lastSkill) || nativeSkills(target).slice(0, 3)
    .reduce((a, b) => (a.mp || 0) >= (b.mp || 0) ? a : b).name;
  target.ban = { skill, turns: 2 };
  ctx.events.push({ type: 'ban', unit: target.id, skill });
}
