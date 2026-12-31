// イベントの表(2026-12-16)。設計: docs/superpowers/specs/2026-12-16-event-shop-design.md
// start: 開始時刻(ミリ秒)。null = まだ決めていない(開催しない)。開催日は絵がそろって公開する日に決める
// 日本時間の y年m月d日 0:00(どの国の端末でも同じ時刻)
export const jst = (y, m, d) => Date.UTC(y, m - 1, d - 1, 15);
export const DAY = 24 * 60 * 60 * 1000;

export const EVENTS = [{
  id: 'w1', name: 'ウィンターカップ', start: jst(2026, 12, 20),   // 2026-12-20 0:00 から5日間(本番の公開。ユーザーの決定)
  days: 5, shopDays: 3,
  desc: '冬の選手権の決勝に、鉄壁の守護神が立ちはだかる。何度も挑んで削り切れ！',
  limited: { ssr: 'sugai-ssr-w1', sr: 'kinpara-sr-w1' },
  gacha: { srShare: 0.3 },   // 限定ガチャ: SSR の半分(PICKUP_SHARE)が限定 SSR、SR の 3割が限定 SR
  // 強敵: Lv ごとに HP・攻撃・防御が伸びる。1回の挑戦は maxTurns ターン
  boss: 'boss-w1', grow: { hp: 1.12, atk: 1.06, def: 1.06 }, maxTurns: 10,
  // メダル: 与えたダメージ medalPer ごとに 1、撃破で killBonus。特効は足し算、覚醒1段階ごとに boostPerAwaken
  medal: { name: 'ウィンターメダル', per: 50, killBonus: 30 },
  boost: { 'sugai-ssr-w1': 0.5, 'kinpara-sr-w1': 0.3 }, boostPerAwaken: 0.05,
  // 初撃破(Lv ごとに1回): メダル Lv×perLv、every の倍数の Lv(until まで)で星片 stones
  firstKill: { perLv: 20, every: 5, until: 20, stones: 100 },
  // ミッション: kind = attempts(挑戦回数)・beaten(倒した強敵の Lv)・damage(累計ダメージ)・withLimited(限定キャラ入りの挑戦)・gachaPulls(限定ガチャ)
  missions: [
    ...[[1, 30], [3, 50], [5, 80], [10, 100], [20, 150], [30, 150], [50, 200]].map(([g, m]) => ({ id: `try-${g}`, kind: 'attempts', goal: g, reward: { medals: m } })),
    ...[[1, 50], [3, 80], [5, 120], [10, 200], [15, 250], [20, 300]].map(([g, m]) => ({ id: `beat-${g}`, kind: 'beaten', goal: g, reward: { medals: m } })),
    ...[[10000, 50, 0], [30000, 80, 0], [50000, 100, 100], [100000, 200, 100], [200000, 300, 200]].map(([g, m, s]) => ({ id: `dmg-${g}`, kind: 'damage', goal: g, reward: { medals: m, ...(s ? { stones: s } : {}) } })),
    { id: 'ltd-1', kind: 'withLimited', goal: 1, reward: { medals: 50 } },
    { id: 'ltd-10', kind: 'withLimited', goal: 10, reward: { medals: 100 } },
    { id: 'gacha-10', kind: 'gachaPulls', goal: 10, reward: { cosmetic: 't-w1-entry' } },
  ],
  // 交換所: kind = char(本体。持っていれば覚醒石)・stone(覚醒石)・stones(星片)・drops(深層の雫。DEEP_READY のときだけ出す)・shards(聖晶)・candy(飴)・cosmetic
  exchange: [
    { id: 'x-kinpara', kind: 'char', target: 'kinpara-sr-w1', price: 300, limit: 1 },
    { id: 'x-kinpara-stone', kind: 'stone', target: 'kinpara-sr-w1', price: 150, limit: 9 },
    { id: 'x-sugai', kind: 'char', target: 'sugai-ssr-w1', price: 3000, limit: 1 },
    { id: 'x-sugai-stone', kind: 'stone', target: 'sugai-ssr-w1', price: 800, limit: 3 },
    { id: 'x-title', kind: 'cosmetic', target: 't-w1-breaker', price: 500, limit: 1 },
    { id: 'x-mat', kind: 'cosmetic', target: 'mat-w1', price: 400, limit: 1 },
    { id: 'x-bg', kind: 'cosmetic', target: 'bg-w1', price: 400, limit: 1 },
    { id: 'x-drops', kind: 'drops', amount: 1, price: 300, limit: 3 },
    { id: 'x-stones', kind: 'stones', amount: 100, price: 40, limit: 20 },
    { id: 'x-shards', kind: 'shards', amount: 10, price: 50, limit: 10 },
    { id: 'x-candy', kind: 'candy', amount: 1, price: 1, limit: Infinity },
  ],
}, {
  // みんなで倒すレイドボス(2026-12-25)。設計: docs/superpowers/specs/2026-12-25-dog-raid-design.md
  // 全員のボスへのダメージの合計で1体を削る。サーバーは Firestore の raids/dog1/players/{uid}
  id: 'dog1', kind: 'raid', name: 'みんなで倒せ!ドン・バーナード', start: jst(2026, 12, 31),   // 12/31 に出してすぐ開く、1/7 の終わりまで(2026-12-31 ユーザー指示)
  devStart: jst(2026, 12, 25),   // dev のサイトでだけ、この日から開く(確かめる用。2026-12-25 ユーザー指示。main.js が start に入れる)
  days: 8, shopDays: 3,
  desc: '巨大わんこが町にあらわれた。みんなの力を合わせて削り切れ！',
  boss: 'boss-dog1', minions: ['dog-chihuahua', 'dog-shiba', 'dog-dachs', 'dog-pome'], maxTurns: 15,
  // hp: Lv1 の HP、grow: Lv ごとの HP の伸び、maxPerWrite: 1回に送れるダメージ(上限なし。2026-12-31 ユーザー指示: 最大ダメージのチェックは無し)、exposedTake: 子分を2匹倒したあとのボスの受けるダメージ
  raid: { hp: 410000, grow: 1.1, statStep: { atk: 0.04, def: 0.03, spd: 0.02, foc: 0.02 }, takeStep: 0.16,
    weaknesses: ['会心', '毒', 'やけど', '電気', '単体攻撃'], maxPerWrite: Infinity, exposedTake: 1.5 },
  medal: { name: 'ほねメダル', per: 50, killBonus: 300, killStones: 50 },
  boost: { 'matsumura-ssr-dog': 0.5 }, boostPerAwaken: 0.05,
  missions: [
    ...[[1, 30], [3, 50], [5, 80], [10, 100], [20, 150], [30, 150], [50, 200]].map(([g, m]) => ({ id: `try-${g}`, kind: 'attempts', goal: g, reward: { medals: m } })),
    ...[[30000, 50, 0], [100000, 80, 0], [300000, 100, 100], [600000, 200, 100], [1000000, 300, 200]].map(([g, m, s]) => ({ id: `dmg-${g}`, kind: 'damage', goal: g, reward: { medals: m, ...(s ? { stones: s } : {}) } })),
    { id: 'ltd-1', kind: 'withLimited', goal: 1, reward: { medals: 50 } },
    { id: 'ltd-10', kind: 'withLimited', goal: 10, reward: { medals: 100 } },
  ],
  exchange: [
    // step: 1回交換するごとに値段が上がる量(2026-12-31 ユーザー指示: 雫を多く、交換するほど高く)
    { id: 'x-matsumura', kind: 'char', target: 'matsumura-ssr-dog', price: 3000, limit: 1 },
    { id: 'x-matsumura-stone', kind: 'stone', target: 'matsumura-ssr-dog', price: 600, step: 200, limit: 5 },
    { id: 'x-drops', kind: 'drops', amount: 1, price: 300, step: 100, limit: 30 },
    { id: 'x-kigurumi', kind: 'cosmetic', target: 'c-matsumura-ssr-dog-kigurumi', price: 10000, limit: 1 },
    { id: 'x-showdog', kind: 'cosmetic', target: 'c-matsumura-ssr-dog-showdog', price: 10000, limit: 1 },
    { id: 'x-reverse', kind: 'cosmetic', target: 'c-matsumura-ssr-dog-reverse', price: 10000, limit: 1 },
    { id: 'x-title', kind: 'cosmetic', target: 't-dog1-tamer', price: 500, limit: 1 },
    { id: 'x-bg', kind: 'cosmetic', target: 'bg-dog1', price: 400, limit: 1 },
    { id: 'x-mat', kind: 'cosmetic', target: 'mat-dog1', price: 400, limit: 1 },
    { id: 'x-stones', kind: 'stones', amount: 100, price: 30, step: 5, limit: 30 },
    { id: 'x-shards', kind: 'shards', amount: 10, price: 40, step: 5, limit: 20 },
    { id: 'x-candy', kind: 'candy', amount: 1, price: 1, limit: Infinity },
  ],
  // 順位の報酬(upTo 位まで)。someday = いつかのチケット、ssrTicket = SSR確定交換チケット、drops = 深層の雫
  bestRewards: [
    { upTo: 1, drops: 2, stones: 300 },
    { upTo: 3, drops: 1, stones: 200 },
    { upTo: 10, stones: 100 },
    { upTo: Infinity, stones: 50 },
  ],
  rankRewards: [
    { upTo: 1, someday: 1, ssrTicket: 1, drops: 3, stones: 500 },
    { upTo: 2, someday: 1, ssrTicket: 1, drops: 2, stones: 400 },
    { upTo: 3, someday: 1, ssrTicket: 1, drops: 2, stones: 300 },
    { upTo: 5, someday: 1, drops: 1, stones: 200 },
    { upTo: 10, someday: 1, stones: 150 },
    { upTo: Infinity, someday: 1, stones: 100 },
  ],
  // みんなの報酬: ボスが Lv まで倒されたら、参加した人(ダメージ1以上)が受け取れる
  commonRewards: Array.from({ length: 10 }, (_, i) => ((i + 1) % 5 ? { lv: i + 1, stones: 100 } : { lv: i + 1, stones: 300, drops: 1 })),
}];
