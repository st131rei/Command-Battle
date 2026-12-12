import { BALANCE } from '../data/balance.js';

const announce = (ctx, unit, trait, extra = {}) => ctx.events.push({ type: 'trait', unit: unit.id, trait, ...extra });

// HP が 0 になった直後に呼ぶ。立ち上がったら true
export function tryRevive(ctx, unit) {
  if (unit.trait !== 'reviveOnce' || unit.traitUsed) return false;
  unit.traitUsed = true;
  unit.hp = Math.ceil(unit.stats.hp * BALANCE.reviveRatio);
  announce(ctx, unit, 'reviveOnce', { hp: unit.hp });
  return true;
}

// 毒を防いだら true(命中判定より前に呼ぶ)
export function blocksPoison(ctx, unit) {
  if (unit.trait !== 'poisonImmune') return false;
  announce(ctx, unit, 'poisonImmune');
  return true;
}

// 特性による確率カウンター。発動したら true
export function rollCounterTrait(ctx, unit) {
  if (unit.trait !== 'counterChance') return false;
  if (ctx.rng() >= BALANCE.counterTraitChance) return false;
  announce(ctx, unit, 'counterChance');
  return true;
}

export function announceFirstStrike(ctx, unit) {
  if (unit.trait === 'firstStrike' && unit.alive) announce(ctx, unit, 'firstStrike');
}

// 特性「再生」(ターン終了時の回復の前に知らせる)
export function announceRegen(ctx, unit) {
  announce(ctx, unit, 'regen');
}
