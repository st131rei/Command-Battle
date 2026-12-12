import { BEATS } from '../data/elements.js';
import { BALANCE } from '../data/balance.js';

export function elementMultiplier(atkEl, defEl) {
  if (BEATS[atkEl] === defEl) return BALANCE.elementAdvantage;
  if (BEATS[defEl] === atkEl) return BALANCE.elementDisadvantage;
  return 1;
}

export function effectiveStat(unit, stat) {
  let v = unit.stats[stat];
  for (const m of unit.mods) if (m.stat === stat) v *= m.mult;
  return v;
}

// 乱数の消費順は「会心判定 → 乱数幅」の2回で固定
export function calcDamage(attacker, defender, power, rng, opts = {}) {
  const atk = effectiveStat(attacker, 'atk');
  const def = effectiveStat(defender, 'def');
  const raw = (power / 100) * atk * (100 / (100 + def)) * BALANCE.damageScale;
  const elem = elementMultiplier(attacker.element, defender.element);
  const critRate = Math.min(BALANCE.critMax, effectiveStat(attacker, 'foc') * BALANCE.critPerFocus);
  const crit = rng() < critRate;
  const variance = BALANCE.varianceMin + (1 - BALANCE.varianceMin) * rng();
  const amount = Math.max(1, Math.round(raw * elem * (opts.mult ?? 1) * (crit ? BALANCE.critMultiplier : 1) * variance));
  return { amount, crit, elem };
}
