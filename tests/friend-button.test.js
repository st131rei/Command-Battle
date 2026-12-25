import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendButton } from '../src/game/friend-button.js';

const base = { myUid: 'me', myProfile: { name: 'わたし', code: 'AAAAAAAA' }, friends: [], requests: [] };
const them = { uid: 'u1', code: 'BBBBBBBB' };

test('friendButton: 自分・コード無しは出さない', () => {
  assert.equal(friendButton({ uid: 'me', code: 'AAAAAAAA' }, base).action, 'none');
  assert.equal(friendButton({ uid: 'u1', code: '' }, base).action, 'none');
});
test('friendButton: フレンド・承認待ちは押せない', () => {
  assert.deepEqual(friendButton(them, { ...base, friends: [{ uid: 'u1', mutual: true }] }), { label: 'フレンドです', action: 'none', disabled: true });
  assert.deepEqual(friendButton(them, { ...base, friends: [{ uid: 'u1', mutual: false }] }), { label: '承認待ち', action: 'none', disabled: true });
});
test('friendButton: 相手から来ていれば承認、プロフィールが無ければフレンド画面へ、それ以外は申請', () => {
  assert.deepEqual(friendButton(them, { ...base, requests: [{ uid: 'u1' }] }), { label: '承認する', action: 'accept', disabled: false });
  assert.deepEqual(friendButton(them, { ...base, myProfile: null }), { label: 'フレンド申請', action: 'goFriends', disabled: false });
  assert.deepEqual(friendButton(them, base), { label: 'フレンド申請', action: 'request', disabled: false });
});
