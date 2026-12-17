import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unreadCount, NEWS, NEWS_CATS, newsOf } from '../src/game/news.js';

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
test('お知らせ: メニューとおまかせのお知らせがある', () => {
  assert.ok(NEWS.find(n => n.id === '2026-12-15-menu').body.some(t => t.includes('おまかせ')));
});
test('お知らせ: 「強化・編成」タブ(覚醒石変換の場所を知らせる)', () => {
  assert.ok(NEWS.find(n => n.id === '2026-12-15-upgrade').body.some(t => t.includes('覚醒石変換')));
});
test('お知らせ: 2026-12-16 のキャラ調整と画面の改善を知らせる', () => {
  assert.ok(NEWS.find(n => n.id === '2026-12-16-balance').body.some(t => t.includes('カフェイン中毒')));
  assert.ok(NEWS.find(n => n.id === '2026-12-16-ui'));
});

test('お知らせの種類: 新機能・開催情報・バグ修正・仕様変更の4つで、どのお知らせもどれか1つ', () => {
  assert.deepEqual(Object.keys(NEWS_CATS), ['feature', 'event', 'fix', 'change']);
  assert.deepEqual(Object.values(NEWS_CATS), ['新機能', '開催情報', 'バグ修正', '仕様変更']);
  for (const n of NEWS) assert.ok(Object.hasOwn(NEWS_CATS, n.cat), n.id);
});
test('お知らせの種類で絞る: all は全部、ほかはその種類だけ(順番はそのまま)', () => {
  const l = [{ id: 'c', cat: 'fix' }, { id: 'b', cat: 'feature' }, { id: 'a', cat: 'fix' }];
  assert.deepEqual(newsOf(l, 'all').map(n => n.id), ['c', 'b', 'a']);
  assert.deepEqual(newsOf(l, 'fix').map(n => n.id), ['c', 'a']);
  assert.deepEqual(newsOf(l, 'event'), []);
});
test('お知らせ: メニューの更新に混ざっていたフレンドの読み込みの修正は「バグ修正」に分ける', () => {
  assert.ok(!NEWS.find(n => n.id === '2026-12-15-menu').body.some(t => t.includes('フレンド画面')));
  assert.equal(NEWS.find(n => n.id === '2026-12-15-friendfix').cat, 'fix');
});

test('お知らせ: 先頭はセーブのクラウド化(新機能)、次に声の録り直し(仕様変更)、キャラ絵の修正(バグ修正)、称号のフレンド表示(新機能)', () => {
  assert.equal(NEWS[0].id, '2026-12-18-cloudsave');
  assert.equal(NEWS[0].cat, 'feature');
  assert.ok(NEWS[0].body.some(t => t.includes('名前とパスワード')));
  assert.ok(NEWS[0].body.some(t => t.includes('サーバーのデータで遊ぶ')));
  assert.equal(NEWS[1].id, '2026-12-17-voice');
  assert.equal(NEWS[1].cat, 'change');
  assert.equal(NEWS[2].id, '2026-12-17-artfix');
  assert.equal(NEWS[2].cat, 'fix');
  assert.equal(NEWS[3].id, '2026-12-17-title');
  assert.equal(NEWS[3].cat, 'feature');
  assert.ok(NEWS[3].body.some(t => t.includes('フレンド')));
  assert.equal(NEWS[4].id, '2026-12-16-shopprice');
});
