import test from 'node:test';
import assert from 'node:assert/strict';
import { pullConfirmation } from '../src/ui/gacha-screen.js';
import { PULL_COST } from '../src/game/save.js';

for (const times of [1, 10]) {
  test(`ガチャ${times}回は確認後にだけ実行する`, () => {
    const calls = [];
    const { actions, body, hideTitle } = pullConfirmation(times, 500, n => calls.push(n));
    assert.ok(body.endsWith('今 500 → 後 ' + (500 - times * PULL_COST)));
    assert.equal(actions[1].label, times + '回引く');
    assert.equal(hideTitle, true);   // 見出しはボタンと同じ文言なので見せない
    actions[0].onClick?.();
    assert.deepEqual(calls, []);
    actions[1].onClick();
    assert.deepEqual(calls, [times]);
  });
}

import { fmtUntil } from '../src/ui/gacha-screen.js';
import { jst } from '../src/data/events.js';
test('ガチャの期限は端末の時間帯によらず日本時間で出す', () => {
  const before = process.env.TZ;
  try {
    for (const tz of ['Asia/Tokyo', 'America/New_York', 'UTC']) {
      process.env.TZ = tz;
      assert.equal(fmtUntil(new Date(jst(2026, 12, 30) - 60 * 1000)), '12/29 23:59 まで', tz);
      assert.equal(fmtUntil(new Date(jst(2027, 1, 1) + 9 * 60 * 1000)), '1/1 00:09 まで', tz);
    }
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
});
