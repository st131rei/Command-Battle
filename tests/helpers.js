// テスト用のユニットを作る(実行時ユニットの形。Task 1 のプランを参照)
export function unit(over = {}) {
  const stats = { hp: 400, mp: 50, atk: 100, def: 100, spd: 50, foc: 0, ...(over.stats || {}) };
  return {
    id: 'A0', side: 'A', charId: 'test', element: 'fire',
    hp: stats.hp, mp: stats.mp, gauge: 0, gaugeMax: 100,
    mods: [], status: { poison: 0 }, guarding: false, countering: false,
    traitUsed: false, alive: true,
    ...over, stats,
  };
}

// 決まった列を返す rng。使い切ったら最後の値を返し続ける
export function seq(...xs) {
  let i = 0;
  return () => xs[Math.min(i++, xs.length - 1)];
}
