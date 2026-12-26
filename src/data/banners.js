import { jst } from './events.js';

export const SPECIAL_BANNERS = [{
  id: 'bd-kinpara', name: 'きんぱら誕生日ガチャ', pickup: 'kinpara-ssr-bd',
  start: jst(2026, 12, 26), end: jst(2026, 12, 29),
}, {
  id: 'bd-naoto', name: 'なおと誕生日ガチャ', pickup: 'naoto-ssr-bd',
  start: jst(2026, 12, 20), end: jst(2026, 12, 23),
}, {
  id: 'pu-ogata', name: 'おがたピックアップガチャ', pickup: 'ogata-ssr-post',
  start: jst(2026, 12, 24), end: jst(2027, 1, 1),
}, {
  id: 'pu-matsumura', name: 'まつむらピックアップガチャ', pickup: 'matsumura-ssr-dog',
  ssrRate: 0.03,   // SSR 3%、その半分(1.5%)がまつむら(2026-12-25 ユーザー指示。2% から戻した)
  start: jst(2026, 12, 24), end: jst(2027, 1, 1),
}];
