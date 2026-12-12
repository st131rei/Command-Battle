import { BALANCE } from '../data/balance.js';
import { aliveUnits, enemySide } from './state.js';
import { calcDamage, effectiveStat } from './damage.js';
import { tryRevive, blocksPoison, rollCounterTrait } from './traits.js';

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
  if (tryRevive(ctx, unit)) return false;
  unit.alive = false;
  ctx.events.push({ type: 'faint', unit: unit.id });
  return true;
}

export function dealDamage(ctx, actor, target, power, opts = {}) {
  const { amount, crit, elem } = calcDamage(actor, target, power, ctx.rng, opts);
  ctx.events.push({ type: 'damage', actor: actor.id, target: target.id, amount, crit, elem, hp: Math.max(0, target.hp - amount) });
  const killed = applyHpLoss(ctx, target, amount);
  addGauge(ctx, actor, killed ? BALANCE.gauge.kill : BALANCE.gauge.attack);
  addGauge(ctx, target, BALANCE.gauge.hit);
  return killed;
}

export function statusChance(actor, target, chance) {
  const v = chance + (effectiveStat(actor, 'foc') - effectiveStat(target, 'foc')) * BALANCE.statusChanceFocus;
  return Math.min(BALANCE.statusChanceMax, Math.max(BALANCE.statusChanceMin, v));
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

// 単体の攻撃(attack / poison)は、相手側に身代わりがいればそちらが受ける
function coverTarget(ctx, actor, skill, target) {
  if (skill.target !== 'enemy' || (skill.kind !== 'attack' && skill.kind !== 'poison')) return target;
  const guard = aliveUnits(ctx.state, target.side).find(u => u.guarding && u.id !== target.id);
  if (!guard) return target;
  ctx.events.push({ type: 'cover', guard: guard.id, for: target.id });
  return guard;
}

// 単体攻撃を受けて生きていれば反撃する。反撃は反撃を呼ばない
function maybeCounter(ctx, attacker, target, skill, opts) {
  if (opts.isCounter || skill.target !== 'enemy' || !target.alive || !attacker.alive) return;
  if (!target.countering && !rollCounterTrait(ctx, target)) return;
  ctx.events.push({ type: 'counter', unit: target.id, target: attacker.id });
  dealDamage(ctx, target, attacker, BALANCE.counterPower, { isCounter: true });
}

function addMod(ctx, unit, skill) {
  unit.mods.push({ stat: skill.stat, mult: skill.mult, turns: skill.turns });
  ctx.events.push({ type: 'mod', unit: unit.id, stat: skill.stat, mult: skill.mult, turns: skill.turns });
}

const POISON_TURNS = 3;

export function applySkill(ctx, actor, skill, targetId, opts = {}) {
  for (const t0 of targetsOf(ctx, actor, skill, targetId)) {
    if (!t0.alive || !actor.alive) continue;
    const t = coverTarget(ctx, actor, skill, t0);
    switch (skill.kind) {
      case 'attack':
        dealDamage(ctx, actor, t, skill.power, opts);
        maybeCounter(ctx, actor, t, skill, opts);
        break;
      case 'poison':
        if (skill.power) dealDamage(ctx, actor, t, skill.power, opts);
        if (t.alive && !blocksPoison(ctx, t)) {
          if (ctx.rng() < statusChance(actor, t, skill.chance)) {
            t.status.poison = POISON_TURNS;
            ctx.events.push({ type: 'status', unit: t.id, status: 'poison', turns: POISON_TURNS });
          } else ctx.events.push({ type: 'miss', actor: actor.id, target: t.id });
        }
        if (skill.power) maybeCounter(ctx, actor, t, skill, opts);
        break;
      case 'buff':
        addMod(ctx, t, skill);
        break;
      case 'debuff':
        if (ctx.rng() < statusChance(actor, t, skill.chance)) addMod(ctx, t, skill);
        else ctx.events.push({ type: 'miss', actor: actor.id, target: t.id });
        break;
      case 'guard':
        t.guarding = true;
        ctx.events.push({ type: 'stance', unit: t.id, stance: 'guard' });
        break;
      case 'counter':
        t.countering = true;
        ctx.events.push({ type: 'stance', unit: t.id, stance: 'counter' });
        break;
      case 'gauge':
        addGauge(ctx, t, skill.amount);
        break;
    }
  }
}

// ターン終了: 毒 → 毒の残り −1 → バフ/デバフの残り −1 → 構えを解く
export function endOfTurn(ctx) {
  for (const u of ctx.state.units) {
    if (u.alive && u.status.poison > 0) {
      const amount = Math.max(1, Math.round(u.stats.hp * BALANCE.poisonRatio));
      ctx.events.push({ type: 'poison', unit: u.id, amount, hp: Math.max(0, u.hp - amount) });
      applyHpLoss(ctx, u, amount);
      u.status.poison -= 1;
    }
    u.mods = u.mods.map(m => ({ ...m, turns: m.turns - 1 })).filter(m => m.turns > 0);
    u.guarding = false;
    u.countering = false;
  }
}
