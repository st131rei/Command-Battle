import { jst } from './events.js';

// ピックアップガチャ(3日ごとに入れ替わる)の順番。恒常の SSR を足したら後ろに足す(途中に入れると今のピックアップがずれる)
export const PICKUP_ORDER = ['nakata-ssr', 'ogata-ssr', 'yamaguchi-ssr', 'usukura-ssr', 'kinpara-ssr', 'naoto-ssr', 'sugai-ssr', 'kazuma-ssr', 'matsumura-ssr'];

export const SPECIAL_BANNERS = [{
  id: 'bd-kazuma', name: 'かずま誕生日ガチャ', pickup: 'kazuma-ssr-bd',
  start: jst(2027, 1, 2), end: jst(2027, 1, 6),   // 2027-01-02 ユーザー指示で今日から(1/5 まで)
}, {
  id: 'bd-kinpara', name: 'きんぱら誕生日ガチャ', pickup: 'kinpara-ssr-bd',
  start: jst(2027, 1, 1), end: jst(2027, 1, 3),   // 2027-01-01 ユーザー指示で復刻(1/2 まで)。元は jst(2026, 12, 26) 〜 jst(2026, 12, 30)
}, {
  id: 'bd-naoto', name: 'なおと誕生日ガチャ', pickup: 'naoto-ssr-bd',
  start: jst(2027, 1, 1), end: jst(2027, 1, 3),   // 2027-01-01 ユーザー指示で復刻(1/2 まで)。元は jst(2026, 12, 20) 〜 jst(2026, 12, 23)
}, {
  id: 'pu-yamaguchi', name: 'やまぐちピックアップガチャ', pickup: 'yamaguchi-ssr-bb',
  start: jst(2026, 12, 31), end: jst(2027, 1, 4),
}, {
  id: 'pu-ogata', name: 'おがたピックアップガチャ', pickup: 'ogata-ssr-post',
  start: jst(2026, 12, 24), end: jst(2027, 1, 3),   // 2027-01-01 ユーザー指示で 1/2 まで延長
}, {
  id: 'pu-matsumura', name: 'まつむらピックアップガチャ', pickup: 'matsumura-ssr-dog',
  ssrRate: 0.03,   // SSR 3%、その半分(1.5%)がまつむら(2026-12-25 ユーザー指示。2% から戻した)
  start: jst(2026, 12, 24), end: jst(2027, 1, 3),   // 2027-01-01 ユーザー指示で 1/2 まで延長
}, {
  id: 'w1-limited', name: 'ウィンターカップ限定ガチャ', pickup: 'sugai-ssr-w1', srPickup: 'kinpara-sr-w1', srShare: 0.3,   // 2027-01-01 ユーザー指示で復刻(1/2 まで)
  start: jst(2027, 1, 1), end: jst(2027, 1, 3),
}];
