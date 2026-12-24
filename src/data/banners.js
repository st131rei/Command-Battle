import { jst } from './events.js';

export const SPECIAL_BANNERS = [{
  id: 'bd-naoto', name: 'なおと誕生日ガチャ', pickup: 'naoto-ssr-bd',
  start: jst(2026, 12, 20), end: jst(2026, 12, 23),
}, {
  id: 'pu-ogata', name: 'おがたピックアップガチャ', pickup: 'ogata-ssr-post',
  start: jst(2026, 12, 24), end: jst(2027, 1, 1),
}, {
  id: 'pu-matsumura', name: 'まつむらピックアップガチャ', pickup: 'matsumura-ssr-dog',
  start: jst(2026, 12, 24), end: jst(2027, 1, 1),
}];
