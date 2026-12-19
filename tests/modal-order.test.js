import { test } from 'node:test';
import assert from 'node:assert/strict';
import { footOrder } from '../src/ui/modal.js';

const labels = acts => footOrder(acts).map(i => acts[i].label);

test('はい・いいえの並び: いいえ側を左、主のボタンを右の端(2026-12-20)', () => {
  assert.deepEqual(labels([{ label: '引き直す', primary: true }, { label: 'キャンセル' }]), ['キャンセル', '引き直す']);
  assert.deepEqual(labels([{ label: 'キャンセル' }, { label: '1回引く', primary: true }]), ['キャンセル', '1回引く']);
  assert.deepEqual(labels([{ label: '買う', primary: true }, { label: '買って使う' }, { label: 'キャンセル' }]), ['キャンセル', '買って使う', '買う']);
  assert.deepEqual(labels([{ label: '外す' }, { label: 'もどる' }]), ['もどる', '外す']);
  assert.deepEqual(labels([{ label: '閉じる', primary: true }]), ['閉じる']);
});
