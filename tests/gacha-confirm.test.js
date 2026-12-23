import test from 'node:test';
import assert from 'node:assert/strict';
import { pullConfirmation } from '../src/ui/gacha-screen.js';
import { PULL_COST } from '../src/game/save.js';

for (const times of [1, 10]) {
  test(`ガチャ${times}回は確認後にだけ実行する`, () => {
    const calls = [];
    const { actions, body } = pullConfirmation(times, 500, n => calls.push(n));
    assert.ok(body.endsWith('今 500 → 後 ' + (500 - times * PULL_COST)));
    assert.equal(actions[1].label, '引く');   // 見出しと同じ「○回引く」を2度書かない
    actions[0].onClick?.();
    assert.deepEqual(calls, []);
    actions[1].onClick();
    assert.deepEqual(calls, [times]);
  });
}
