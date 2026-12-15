import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unreadCount, NEWS } from '../src/game/news.js';

const list = [{ id: 'c' }, { id: 'b' }, { id: 'a' }];   // 新しい順

test('お知らせ: 最後に読んだものより新しい数が未読', () => {
  assert.equal(unreadCount(list, 'c'), 0);
  assert.equal(unreadCount(list, 'b'), 1);
  assert.equal(unreadCount(list, 'a'), 2);
});

test('お知らせ: まだ一度も開いていない・知らない id なら全部未読', () => {
  assert.equal(unreadCount(list, null), 3);
  assert.equal(unreadCount(list, 'zzz'), 3);
});

test('お知らせのデータ: 新しい順、id は重ならず、日付・題・本文がある', () => {
  assert.ok(NEWS.length > 0);
  const ids = NEWS.map(n => n.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const n of NEWS) {
    assert.match(n.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(n.title && Array.isArray(n.body) && n.body.length && n.body.every(t => typeof t === 'string' && t));
  }
  const dates = NEWS.map(n => n.date);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('お知らせ: 画面の新しい見た目(第1弾)で、星片の名前の変更を知らせる', () => {
  const ui = NEWS.find(n => n.id === '2026-12-15-ui');
  assert.ok(ui.body.some(t => t.includes('星片')));
});
test('お知らせ: 先頭はメニューとおまかせ', () => {
  assert.equal(NEWS[0].id, '2026-12-15-menu');
  assert.ok(NEWS[0].body.some(t => t.includes('おまかせ')));
});
