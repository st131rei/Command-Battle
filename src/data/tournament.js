// 大会モードの決めごと(2027-01-02)。人数・報酬・強さのレベル
export const TOUR = {
  min: 2, max: 16,
  rewardMin: 4,   // 報酬はこの人数以上の大会だけ
  rewards: [{ stones: 500, drops: 3 }, { stones: 300, drops: 2 }, { stones: 200, drops: 1 }],   // 1〜3位
  rewardRest: { stones: 100 },   // 4位以下
  level: 50,
};
