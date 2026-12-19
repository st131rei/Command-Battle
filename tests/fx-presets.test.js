import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, ROLE_COLORS, QUALITY, resolvePreset, MAX_FLASH } from '../src/ui/fx/presets.js';

test('presets: extends で元の値を受け継ぎ、書いた所だけ上書きする(入れ子も)', () => {
  const p = resolvePreset('crit');
  assert.equal(p.ms, PRESETS.hit.ms);                         // 受け継ぐ
  assert.equal(p.hitstop, PRESETS.crit.hitstop);              // 上書き
  assert.equal(p.sparks.life, PRESETS.hit.sparks.life);       // 入れ子の受け継ぎ
  assert.equal(p.sparks.count, PRESETS.crit.sparks.count);    // 入れ子の上書き
  assert.equal('extends' in p, false);
});

test('presets: overrides は最後に重ねる。元の表は変えない', () => {
  const before = JSON.stringify(PRESETS);
  const p = resolvePreset('hit', { overrides: { shake: { px: 20 } } });
  assert.equal(p.shake.px, 20);
  assert.equal(p.shake.ms, PRESETS.hit.shake.ms);
  assert.equal(JSON.stringify(PRESETS), before);
});

test('presets: 色の名前は役割の色にする(書いた色はそのまま)', () => {
  assert.equal(resolvePreset('hit').sparks.color, ROLE_COLORS.attack);
  assert.equal(resolvePreset('hit', { overrides: { sparks: { color: '#123456' } } }).sparks.color, '#123456');
});

test('presets: 品質で粒子の数・残像を減らす', () => {
  const high = resolvePreset('crit'), low = resolvePreset('crit', { quality: 'low' }), off = resolvePreset('crit', { quality: 'off' });
  assert.equal(low.sparks.count, Math.round(high.sparks.count * QUALITY.low.particles));
  assert.equal(off.sparks.count, 0);
  assert.equal(low.quality, 'low');
  assert.equal(resolvePreset('lunge', { quality: 'low' }).afterimage.count, 0);
  assert.ok(off.shake.px < high.shake.px);
});

test('presets: 強さは揺れ・粒子・フラッシュに掛け、フラッシュは上限で止める', () => {
  const one = resolvePreset('crit'), two = resolvePreset('crit', { intensity: 2 });
  assert.equal(two.shake.px, one.shake.px * 2);
  assert.equal(two.sparks.count, one.sparks.count * 2);
  assert.ok(two.flash.alpha <= MAX_FLASH);
  assert.equal(resolvePreset('crit', { intensity: 0 }).sparks.count, 0);
});

test('presets: 知らない名前・extends の輪はエラー', () => {
  assert.throws(() => resolvePreset('nope'));
  assert.throws(() => resolvePreset('a', { presets: { a: { extends: 'b' }, b: { extends: 'a' } } }));
});

test('presets: すべての演出が解決できる', () => {
  for (const name of Object.keys(PRESETS)) for (const q of Object.keys(QUALITY)) assert.ok(resolvePreset(name, { quality: q }), `${name} ${q}`);
});
