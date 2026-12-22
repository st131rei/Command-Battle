import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { DEEP } from '../src/data/deep.js';
import { DEEP_LAYOUT, DEEP_LINKS, iconKey, iconSrc } from '../src/ui/deep-look.js';

const { aspect, core, tiles } = DEEP_LAYOUT;
// 高さの目盛りでの距離
const dist = (a, b) => Math.hypot((a.x - b.x) / 100 * aspect * 100, a.y - b.y);

test('深層の形: マスは 10 個で欄に収まり、核ともほかのマスとも重ならない', () => {
  assert.equal(tiles.length, DEEP.slots);
  for (const t of [core, ...tiles]) {
    const rx = t.r / aspect;   // 半径を幅の % に直す
    assert.ok(t.x - rx >= 0 && t.x + rx <= 100, `x ${t.x}`);
    assert.ok(t.y - t.r >= 0 && t.y + t.r <= 100, `y ${t.y}`);
  }
  const all = [core, ...tiles];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    assert.ok(dist(all[i], all[j]) > all[i].r + all[j].r + 1, `${i - 1} と ${j - 1} が重なる`);
  }
});

test('深層の形: 特別なマスは普通のマスより大きい', () => {
  for (const s of DEEP.special) for (let i = 0; i < 8; i++) assert.ok(tiles[s].r > tiles[i].r);
});

test('深層の形: 線はどのマスにもつながる', () => {
  for (let i = 0; i < DEEP.slots; i++) assert.ok(DEEP_LINKS.some(l => l.includes(i)), `マス${i}`);
  for (const [a, b] of DEEP_LINKS) for (const v of [a, b]) assert.ok(v === 'core' || (v >= 0 && v < DEEP.slots));
});

test('深層の絵: 普通は stat、特別は kind、未解放は null', () => {
  assert.equal(iconKey(null, 0), null);
  assert.equal(iconKey(null, 8), null);
  assert.equal(iconKey({ rank: 'SR', stat: 'atk' }, 0), 'atk');
  assert.equal(iconKey({ rank: 'SSR', kind: 'crit' }, 8), 'crit');
  assert.equal(iconSrc('atk'), 'assets/ui/deep/atk-128.png');
});

test('深層の絵: キーはすべて絵のファイルがある', () => {
  for (const k of [...DEEP.STATS, ...Object.keys(DEEP.kinds)]) assert.ok(existsSync(new URL(`../${iconSrc(k)}`, import.meta.url)), k);
});
