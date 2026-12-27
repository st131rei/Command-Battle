import test from 'node:test';
import assert from 'node:assert/strict';
import home from '../src/ui/screens/home.js';

test('ホームを出している間だけ、イベントの札の残り時間を描き直す', () => {
  let watching = 0;
  const ctx = { renderHomeChar() {}, watchEvent: () => { watching++; return () => { watching--; }; } };
  const hide = home.show(ctx);
  assert.equal(watching, 1);
  hide();
  assert.equal(watching, 0);
});
