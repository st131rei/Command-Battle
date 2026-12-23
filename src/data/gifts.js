import { jst } from './events.js';

export const GIFTS = [
  {
    id: 'bd-naoto-2026', char: 'naoto-ssr-bd', title: 'なおとの誕生日プレゼント',
    celebrate: {
      title: 'なおと、Happy Birthday!!',
      after: 'なおとSSR【バースデーボーイ】を獲得しました！プレゼントBOXをご確認ください。',
    },
    text: 'なおとの誕生日を記念して、なおと SSR〈バースデーボーイ〉をプレゼント！',
  },
  {
    id: 'ny-ogata-2027', char: 'ogata-ssr-post', title: 'おがたのお年玉',
    start: jst(2027, 1, 1),
    celebrate: {
      title: 'あけましておめでとう!',
      after: 'おがたSSR【郵便屋さん】を獲得しました！プレゼントBOXをご確認ください。',
    },
    text: '新年を記念して、おがた SSR〈郵便屋さん〉をプレゼント!',
  },
];
