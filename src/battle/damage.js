import { BALANCE } from '../data/balance.js';

export function effectiveStat(unit, stat) {
  let up = 1, down = 1;
  for (const m of unit.mods) if (m.stat === stat) { if (m.mult > 1) up *= m.mult; else down *= m.mult; }
  if (stat === 'atk') up = Math.min(up, BALANCE.atkBuffCap);   // 攻撃の強化は重ねても上限まで
  return unit.stats[stat] * up * down;
}

// 乱数の消費順は「会心判定 → 乱数幅」の2回で固定
export function calcDamage(attacker, defender, power, rng, opts = {}) {
  const atk = effectiveStat(attacker, 'atk');
  const def = effectiveStat(defender, 'def');
  const raw = (power / 100) * atk * (100 / (100 + def)) * BALANCE.damageScale;
  const critRate = Math.min(BALANCE.critMax, effectiveStat(attacker, 'foc') * BALANCE.critPerFocus);
  const crit = rng() < critRate;
  const variance = BALANCE.varianceMin + (1 - BALANCE.varianceMin) * rng();
  const amount = Math.max(1, Math.round(raw * (opts.mult ?? 1) * (crit ? BALANCE.critMultiplier : 1) * variance));
  return { amount, crit };
}
