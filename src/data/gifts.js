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
    id: 'post-ogata-2026', char: 'ogata-ssr-post', title: 'おがたからのお届け物',
    start: jst(2026, 12, 24),
    celebrate: {
      title: 'おがたが配達に来た!',
      after: 'おがたSSR【郵便屋さん】を獲得しました！プレゼントBOXをご確認ください。',
    },
    text: 'おがた SSR〈郵便屋さん〉をお届けします!',
  },
];
