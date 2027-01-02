import { jst } from './events.js';

export const GIFTS = [
  {
    id: 'bd-kazuma-2027', char: 'kazuma-ssr-bd', title: 'かずまの誕生日プレゼント',
    start: jst(2027, 1, 2),   // 2027-01-02 ユーザー指示で今日から
    celebrate: {
      title: 'かずま、Happy Birthday!!',
      after: 'かずまSSR【バースデードクター】を獲得しました！プレゼントBOXをご確認ください。',
    },
    text: 'かずまの誕生日を記念して、かずま SSR〈バースデードクター〉をプレゼント！',
  },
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
  {
    id: 'dog-matsumura-2026', char: 'matsumura-ssr-dog', title: 'まつむらとアレンがやって来た',
    start: jst(2026, 12, 25),
    celebrate: {
      title: 'まつむらとアレンがやって来た!',
      after: 'まつむらSSR【ドッグトレーナー】を獲得しました！プレゼントBOXをご確認ください。',
    },
    text: 'まつむら SSR〈ドッグトレーナー〉と相棒のアレンをプレゼント！',
  },
  {
    id: 'bd-kinpara-2026', char: 'kinpara-ssr-bd', title: 'きんぱらの誕生日プレゼント',
    start: jst(2026, 12, 26),
    celebrate: {
      title: 'きんぱら、Happy Birthday!!',
      after: 'きんぱらSSR【非番の自衛官】を獲得しました！プレゼントBOXをご確認ください。',
    },
    text: 'きんぱらの誕生日を記念して、きんぱら SSR〈非番の自衛官〉をプレゼント！',
  },
];
