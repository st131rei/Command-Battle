import { spotCount } from './spot.js';
import { BALANCE } from '../data/balance.js';

export function effectiveStat(unit, stat) {
  let up = 1, down = 1;
  for (const m of unit.mods) if (m.stat === stat) { if (m.mult > 1) up *= m.mult; else down *= m.mult; }
  if (stat === 'atk') up = Math.min(up, BALANCE.atkBuffCap);   // 攻撃の強化は重ねても上限まで
  if (unit.rage) up *= BALANCE.dog.rageStat;   // 逆鱗モードは全ステータス rageStat 倍(HP・MPは逆鱗に入るときに掛ける)
  if (stat === 'def' || stat === 'foc') down *= BALANCE.spot.mult ** spotCount(unit);   // 索敵: 1個につき集中と防御×0.85(2026-12-26)
  return unit.stats[stat] * up * down;
}

// 乱数の消費順は「会心判定 → 乱数幅」の2回で固定
export function calcDamage(attacker, defender, power, rng, opts = {}) {
  const atk = effectiveStat(attacker, 'atk');
  const def = effectiveStat(defender, 'def') * (opts.pierce ? BALANCE.pierceDef : 1);   // 発勁: 防御の半分を無視(2027-01-03。前は全部無視)
  const raw = (power / 100) * atk * (BALANCE.defK / (BALANCE.defK + def)) * BALANCE.damageScale;
  const critRate = Math.min(BALANCE.critMax, effectiveStat(attacker, 'foc') * BALANCE.critPerFocus) + (attacker.deep?.crit || 0);   // 深層解放の会心率は上限の後に足す
  const crit = rng() < critRate;
  const variance = BALANCE.varianceMin + (1 - BALANCE.varianceMin) * rng();
  const deep = (1 + (attacker.deep?.dmgUp || 0)) * (1 - (defender.deep?.dmgDown || 0));   // 深層解放の与ダメ・被ダメ(最後に掛ける)
  const amount = Math.max(1, Math.round(raw * (opts.mult ?? 1) * (crit ? BALANCE.critMultiplier : 1) * variance * deep * (attacker.managerAttack ?? 1) * (crit && defender.weakness === '会心' ? BALANCE.raid.weakness : 1) * damageTaken(defender)));
  return { amount, crit };
}

// サドンデス: suddenStart ターン目から 1.5倍、suddenEvery ターンごとに +0.5(10〜14: 1.5、15〜19: 2、20: 2.5)
export function lateMultiplier(turn) {
  const { suddenStart, suddenEvery, suddenFirst, suddenStep } = BALANCE;
  if (turn < suddenStart) return 1;
  return suddenFirst + Math.floor((turn - suddenStart) / suddenEvery) * suddenStep;
}

// 攻撃1回のダメージ(ユニットへもアレンへも、すべての攻撃がここを通る)。pre: サドンデスより前に掛ける倍率
// 浮動小数の掛け算の順は (pre の中の順) × サドンデスで固定(順を変えると、まれに四捨五入の結果が変わる)
export function strike(ctx, attacker, defender, power, pre = 1, pierce) {
  return calcDamage(attacker, defender, power, ctx.rng, { pierce, mult: pre * lateMultiplier(ctx.state.turn) });
}

// 受けるダメージの倍率(攻撃・継続ダメージ)。逆鱗モードは0.4倍(2026-12-25)。逆鱗の必殺で失うHPは含めない
// 被ダメ軽減(2027-01-03)は祝福と掛け合わせて cutFloor より下げない
export const damageTaken = unit => guardOf(unit) * (unit.rage ? BALANCE.dog.rageTake : 1)
  * (unit.managerTake ?? 1)
  * (unit.raidTake ?? 1) * (unit.exposed ? unit.exposedTake : 1);   // レイドのボスの無防備(2026-12-25)

// 祝福 × 被ダメ軽減(mods の stat 'cut'、mult < 1 が強化。addMod で1つにまとめる)
function guardOf(unit) {
  const bless = unit.trait === 'blessing' ? BALANCE.blessingTake : 1;
  const cut = (unit.mods ?? []).reduce((a, m) => (m.stat === 'cut' ? a * m.mult : a), 1);
  return cut === 1 ? bless : Math.max(BALANCE.cutFloor, bless * cut);
}
// 強化か(弱体でなく)。被ダメ軽減だけは倍率が 1 より小さいほうが強化
export const isBuff = m => (m.stat === 'cut' ? m.mult < 1 : m.mult > 1);
export const isDebuff = m => (m.stat === 'cut' ? m.mult > 1 : m.mult < 1);
