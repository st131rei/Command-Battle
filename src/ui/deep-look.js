import { isSpecial } from '../game/deep.js';

// 深層解放のマスの並び(2026-12-23)。線は飾り(どのマスからでも解放できる)
// 欄は 横:縦 = aspect の箱。x は箱の幅に対する %、y と r(半径)は箱の高さに対する %
// 0〜7 = 普通のマス(核を囲む輪)、8・9 = 特別なマス(左右の外側)。設計 docs/superpowers/specs/2026-12-23-deep-look-design.md
const ASPECT = 1.5;
const W = ASPECT * 100;   // 幅を高さの目盛りで表した長さ
const round = v => Math.round(v * 10) / 10;
const at = (ux, y, r) => ({ x: round(ux / W * 100), y: round(y), r });
const ring = Array.from({ length: 8 }, (_, k) => {
  const a = (22.5 + 45 * k) * Math.PI / 180;
  return at(W / 2 + 47 * Math.cos(a), 50 + 36 * Math.sin(a), 10);   // 横に少し広い輪
});
export const DEEP_LAYOUT = { aspect: ASPECT, core: at(W / 2, 50, 14), tiles: [...ring, at(12, 50, 11), at(W - 12, 50, 11)] };
export const DEEP_LINKS = [
  ...ring.map((_, i) => ['core', i]),
  ...ring.map((_, i) => [i, (i + 1) % 8]),
  [8, 3], [8, 4], [9, 0], [9, 7],
];

// マスの絵のキー。未解放は null
export const iconKey = (tile, slot) => (tile ? (isSpecial(slot) ? tile.kind : tile.stat) : null);
export const iconSrc = key => `assets/ui/deep/${key}-128.png`;
