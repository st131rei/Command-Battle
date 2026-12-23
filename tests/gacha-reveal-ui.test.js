import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIP_MS, flipDelay, isSwipe, isUpSwipe, isMatSwipe, toScreen } from '../src/ui/gacha-reveal.js';

test('一気にめくる間: 飴とSSRは200ms、SRは光を含めて650ms。裏返りは0.4秒以上', () => {
  assert.equal(flipDelay('candy'), 200);
  assert.equal(flipDelay('SR'), 650);
  assert.equal(flipDelay('SSR'), 200);
  assert.ok(FLIP_MS >= 400);   // 表示されるだけに見えない長さ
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

test('縦持ち(画面を90度回している)では、指を右へ動かすと画面の上へのスワイプ', () => {
  assert.deepEqual(toScreen(40, 0, true), [0, -40]);
  assert.ok(isUpSwipe(...toScreen(40, 0, true)));
  assert.ok(!isUpSwipe(...toScreen(0, -40, true)));
  assert.deepEqual(toScreen(5, -40, false), [5, -40]);
});
