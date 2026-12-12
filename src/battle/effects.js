import { BALANCE } from '../data/balance.js';
import { aliveUnits, enemySide } from './state.js';
import { calcDamage } from './damage.js';

export function addGauge(ctx, unit, amount) {
  if (!unit.alive) return;
  const v = Math.min(unit.gaugeMax, unit.gauge + amount);
  if (v === unit.gauge) return;
  unit.gauge = v;
  ctx.events.push({ type: 'gauge', unit: unit.id, value: v });
}

// HP を減らし、0 になったら戦闘不能にする。倒したら true
export function applyHpLoss(ctx, unit, amount) {
  unit.hp = Math.max(0, unit.hp - amount);
  if (unit.hp > 0) return false;
  unit.alive = false;
  ctx.events.push({ type: 'faint', unit: unit.id });
  return true;
}

export function dealDamage(ctx, actor, target, power, opts = {}) {
  const { amount, crit, elem } = calcDamage(actor, target, power, ctx.rng, opts);
  ctx.events.push({ type: 'damage', actor: actor.id, target: target.id, amount, crit, elem });
  const killed = applyHpLoss(ctx, target, amount);
  addGauge(ctx, actor, killed ? BALANCE.gauge.kill : BALANCE.gauge.attack);
  addGauge(ctx, target, BALANCE.gauge.hit);
  return killed;
}

function targetsOf(ctx, actor, skill, targetId) {
  const { state } = ctx;
  switch (skill.target) {
    case 'enemyAll': return aliveUnits(state, enemySide(actor.side));
    case 'allyAll': return aliveUnits(state, actor.side);
    case 'self': return [actor];
    default: return state.units.filter(u => u.id === targetId && u.alive);
  }
}

export function applySkill(ctx, actor, skill, targetId, opts = {}) {
  for (const t of targetsOf(ctx, actor, skill, targetId)) {
    if (!t.alive) continue;
    if (skill.kind === 'attack') dealDamage(ctx, actor, t, skill.power, opts);
  }
}
