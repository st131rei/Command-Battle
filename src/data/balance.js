// 調整用の数値。遊んでみて直すときはここだけ触る
export const BALANCE = {
  damageScale: 0.5,          // 生ダメージ = power/100 × atk × 100/(100+def) × damageScale
  varianceMin: 0.9,          // 乱数幅 0.9〜1.0
  critMultiplier: 1.5,
  critPerFocus: 1 / 400, critMax: 0.5,   // 会心率 = min(critMax, foc × critPerFocus)
  gauge: { action: 15, hit: 10, kill: 15 },   // 技を使う(攻撃・支援・弱体…)1回 +15、被弾1回 +10、敵を倒すと +15
  combo: [1, 1.2, 1.5],       // その側で n 発目の必殺技の倍率
  poisonRatio: 0.1,           // 毒: 毎ターン終了時に最大HP の 10%
  statusChanceFocus: 1 / 200, statusChanceMin: 0.1, statusChanceMax: 0.95,
  reviveRatio: 0.3,
  counterPower: 60,
  counterTraitChance: 0.2,   // 特性「確率カウンター」
  lateStart: 30, lateStep: 0.1,   // 長期戦: 31ターン目からダメージ 1.1倍、1.2倍…
  regenRatio: 0.05,          // 特性「再生」: ターン終了時に最大HP の 5%
};
