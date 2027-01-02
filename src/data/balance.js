// 調整用の数値。遊んでみて直すときはここだけ触る
export const BALANCE = {
  raid: { minions: 2, weakness: 1.5 },
  spot: { mult: 0.85, turns: 5, max: 5 },
  banTurns: 3,   // BAN で技を封じるターン数(2026-12-26 ユーザー指示: 2→3)
  dog: { hpRatio: 0.6, chasePower: 60, stayMult: 1.3, stayMax: 3, rageStat: 1.2, keepsakeMult: 1.2, rageTake: 0.4, markTurns: 3 },
  defK: 40,                  // 防御補正 = defK / (defK + def)
  damageScale: 0.85,
  varianceMin: 0.9,          // 乱数幅 0.9〜1.0
  critMultiplier: 2.0,
  critPerFocus: 1 / 500, critMax: 1.0,   // 会心率 = min(critMax, foc × critPerFocus)
  gauge: { action: 15, hit: 10, kill: 15 },   // 技を使う(攻撃・支援・弱体…)1回 +15、被弾1回 +10、敵を倒すと +15
  // 継続ダメージ: ターンの終わりに、かけた人の(かけた時点の)攻撃 × ratio。turns ターン続き、重ねると足される
  dots: {
    poison: { name: '毒', ratio: 0.7, turns: 3 },
    bruise: { name: '打撲', ratio: 0.4, turns: 2 },
    shock: { name: '電気', ratio: 0.45, turns: 3 },
    devour: { name: '食撃', ratio: 0.3, turns: 3 },   // 与えたぶん、かけた人が回復する
    burn: { name: 'やけど', ratio: 0.6, turns: 2 },
  },
  softenKinds: ['poison', 'burn'],   // 半減(まつむら SSR の乾杯)で半分にする継続ダメージ
  preparedGauge: 20,         // 特性「予習済み」: 試合開始時の味方全員の必殺ゲージ
  caffeineLimit: 3, caffeineBlockTurns: 2, caffeineExtend: 1,   // カフェインチャージ: この回数使うとカフェイン中毒(自分が回復無効 このターン数)
  blessingTake: 0.8,
  cutFloor: 0.5,             // 被ダメ軽減(祝福と合わせて)の下限(2027-01-03)
  toughRatio: 0.5,           // 特性「タフネス」: 受ける継続ダメージの倍率
  mpRegen: 10, mpRegenTrait: 15,   // ターンの終わりの MP 回復(特性「MP回復+」は 15)。2026-12-14 5/10 から上げた
  mpScale: 0.5,    // キャラの MP を元の値の何倍にするか(2026-12-14 半分に。最も多いかずま SSR が最大育成で 100)
  mpStart: 0.5,    // 試合開始時の MP = 最大 MP × これ(2026-12-14)
  anchorMult: 1.5,           // 特性「アンカー」: 最後に動いたときのダメージ倍率
  speedStarChance: 0.3,
  fielderTake: 0.7,
  finePlayTake: 0.3,
  finePlayLimit: 3,
  advanceMult: 1.3,    // 盗塁で強化がないとき味方に付ける攻撃の強化(重ねがけできる。2027-01-01)
  advanceTurns: 2,
  advanceScore: 10,
  wallMaxHits: 3,
  homeRunHp: 0.3,
  homeRunPower: 300,
  holyChance: 0.2,           // 特性「聖なる光」: 攻撃の技のあと同じ技をもう1回の確率
  smallHp: 0.8,              // 特性「スモール」: ターンの始めに HP がこの割合以上なら2回行動
  statusChanceFocus: 1 / 200, statusChanceMin: 0.1, statusChanceMax: 0.95,
  reviveRatio: 0.3,
  counterPower: 60,
  counterTraitChance: 0.2,    // 特性「確率カウンター」
  healScale: 0.7,             // 回復技の回復量の倍率(データを作るときに掛ける)
  atkBuffCap: Infinity,       // 攻撃の強化を重ねたときの上限(強化の分だけ)。2026-12-13 一度 1.5 にしたが元に戻した(上限なし)
  atkBuffScale: 1,            // 攻撃の強化技の上がり幅に掛ける。2026-12-13 一度 0.5 にしたが元に戻した
  // サドンデス(2026-12-13 ユーザーの指示): suddenStart ターン目からダメージ 1.5倍、suddenEvery ターンごとに +suddenStep。
  // lastTurn ターン目の終わりに決着していなければ、倒した数 → 残りの体力の合計 で判定(それでも同じなら引き分け)
  suddenStart: 10, suddenEvery: 5, suddenFirst: 1.5, suddenStep: 0.5, lastTurn: 20,
  pierceDef: 0.5,            // 発勁(pierce): 相手の防御をこの倍率で計算する(2027-01-03 0 → 0.5。半分を無視)
  roundsRatio: 0.05,         // 特性「回診」: ターン終了時に、HP の割合が一番低い味方を、その味方の最大HP の 5% 回復
  regenRatio: 0.04,          // 特性「再生」: ターン終了時に最大HP の 4%(2026-12-13 5% から下げた)
};
