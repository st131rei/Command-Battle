// 深層解放の数値(2026-12-15)。直すときはここだけ触る。設計: docs/superpowers/specs/2026-12-15-deep-unlock-design.md
export const DEEP = {
  slots: 10,
  special: [8, 9],   // 特別なマス(戦い方の効果)。0〜7 は普通のマス(1つのステータス +%)
  rates: { R: 0.65, SR: 0.25, SSR: 0.10 },
  cost: { normal: { unlock: 1, reroll: 200 }, special: { unlock: 3, reroll: 300 } },   // 解放 = 深層の雫、引き直し = 飴
  STATS: ['hp', 'mp', 'atk', 'def', 'spd', 'foc'],
  statPct: { R: 0.02, SR: 0.04, SSR: 0.06 },
  kinds: {
    dmgUp: { R: 0.03, SR: 0.05, SSR: 0.08 },     // 与ダメージアップ
    dmgDown: { R: 0.03, SR: 0.05, SSR: 0.08 },   // 被ダメージダウン
    crit: { R: 0.03, SR: 0.05, SSR: 0.08 },      // 会心率アップ(上限 100% の後に足す)
    mpStart: { R: 0.10, SR: 0.20, SSR: 0.30 },   // 開始時の MP(最大 MP に対して)
    gauge: { R: 0.10, SR: 0.20, SSR: 0.30 },     // 必殺ゲージのたまりやすさ
  },
  // 戦闘力に足す仮の値(効果 1.0 あたり)。目盛りを測るまでの仮
  power: { dmgUp: 1500, dmgDown: 1200, crit: 800, mpStart: 200, gauge: 300 },
};
export const DEEP_STAT_NAMES = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };
export const DEEP_STAT_SHORT = { hp: 'H', mp: 'M', atk: '攻', def: '防', spd: '速', foc: '集' };
export const DEEP_KIND_NAMES = { dmgUp: '与ダメージアップ', dmgDown: '被ダメージダウン', crit: '会心率アップ', mpStart: '開始時のMPアップ', gauge: 'ゲージがたまりやすい' };
export const RANKS = ['R', 'SR', 'SSR'];
