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
