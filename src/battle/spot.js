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

export function defaultBan(target) {
  const skills = nativeSkills(target).slice(0, 3);   // MP 不足で通常攻撃に替わっていても、もとの技を封じる
  const last = skills.findIndex(s => s.name === target.lastSkill && s.name !== '通常攻撃');
  if (last >= 0) return last;
  return skills.reduce((best, s, i) => (s.mp ?? 0) > (skills[best].mp ?? 0) ? i : best, 0);
}

export function banSkill(ctx, actor, target, ban = defaultBan(target), name) {
  const skill = name ?? nativeSkills(target)[ban ?? defaultBan(target)].name;
  target.ban = { skill, turns: BALANCE.banTurns };
  ctx.events.push({ type: 'ban', unit: target.id, skill });
}
