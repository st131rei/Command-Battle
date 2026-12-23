import test from 'node:test';
import assert from 'node:assert/strict';
import { flipDelay, isSwipe, isUpSwipe, isMatSwipe } from '../src/ui/gacha-reveal.js';

test('飴は150ms、SRは光を含めて500ms、SSRは専用演出後に150ms', () => {
  assert.equal(flipDelay('candy'), 150);
  assert.equal(flipDelay('SR'), 500);
  assert.equal(flipDelay('SSR'), 150);
});

test('向きを問わず移動距離30pxからスワイプ', () => {
  for (const [x, y] of [[30, 0], [0, -30], [-18, 24], [22, 22]]) assert.ok(isSwipe(x, y));
  for (const [x, y] of [[0, 0], [29.9, 0], [21, -21]]) assert.ok(!isSwipe(x, y));
});

test('山札は上方向、マットは上方向と左右の30px以上で反応する', () => {
  for (const check of [isUpSwipe, isMatSwipe]) {
    assert.ok(check(0, -30));
    assert.ok(check(-18, -24));
    assert.ok(!check(0, -29));
    assert.ok(!check(0, 30));
    assert.ok(!check(18, 24));
  }
  for (const dx of [-30, 30]) {
    assert.ok(!isUpSwipe(dx, -1));
    assert.ok(isMatSwipe(dx, 0));
  }
});
