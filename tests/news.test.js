import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unreadCount, NEWS, NEWS_CATS, newsOf } from '../src/game/news.js';
import { EVENTS } from '../src/data/events.js';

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

test('お知らせはログインボーナスから前の順序を保つ', () => {
  const L = NEWS.slice(NEWS.findIndex(n => n.id === '2026-12-21-login-bonus'));
  assert.equal(L[0].id, '2026-12-21-login-bonus');
  assert.equal(L[0].cat, 'feature');
  assert.equal(L[1].id, '2026-12-20-candy-exchange');
  assert.equal(L[1].cat, 'event');
  assert.equal(L[2].id, '2026-12-20-shop-tabs');
  assert.equal(L[2].cat, 'change');
  assert.equal(L[3].id, '2026-12-20-bd-gacha');
  assert.equal(L[3].cat, 'event');
  assert.equal(L[4].id, '2026-12-20-bd-naoto');
  assert.equal(L[4].cat, 'event');
  const past = L.slice(5);
  assert.equal(past[0].id, '2026-12-20-google');
  assert.equal(past[0].cat, 'fix');
  assert.equal(past[1].id, '2026-12-20-feedback');
  assert.equal(past[1].cat, 'feature');
  // 未読は「最後に読んだ id より上」で数えるので、新しいお知らせは必ず一番上に足す
  // イベントのお知らせの日付は開始日に合わせて変える(docs/events/w1-release.md)ので、id は「<date>-event-w1」で、date は開始日(JST)
  // 2026-12-20 のテンポのお知らせはイベントの上(新しいものは一番上に足す)
  // 2026-12-20 の札の直しはその上
  // フレンド画面の作り直し(仕様変更)はさらにその上
  assert.equal(past[2].id, '2026-12-20-friends');
  assert.equal(past[2].cat, 'change');
  assert.equal(past[3].id, '2026-12-20-badge');
  assert.equal(past[3].cat, 'fix');
  assert.equal(past[4].id, '2026-12-20-tempo');
  const ev = past[5];
  assert.equal(ev.id, `${ev.date}-event-w1`);
  assert.equal(ev.cat, 'event');
  const w1 = EVENTS.find(e => e.id === 'w1');
  if (w1.start) assert.equal(ev.date, new Date(w1.start + 9 * 3600 * 1000).toISOString().slice(0, 10));
  assert.deepEqual(past.slice(6, 16).map(n => [n.id, n.cat, n.deep]), [['2026-12-19-boot', 'change', undefined], ['2026-12-19-fix', 'fix', undefined], ['2026-12-19-fx', 'change', undefined], ['2026-12-19-ui', 'change', undefined], ['2026-12-19-tempo', 'change', undefined], ['2026-12-18-text', 'change', undefined], ['2026-12-18-cpu-fixed', 'change', undefined], ['2026-12-18-quickgrow', 'feature', undefined], ['2026-12-18-tower', 'feature', true], ['2026-12-18-deepstat', 'change', true]]);
  assert.deepEqual(past.slice(16, 20).map(n => [n.id, n.cat]), [
    ['2026-12-18-offline', 'feature'], ['2026-12-18-shoptabs', 'change'], ['2026-12-18-combodetail', 'feature'], ['2026-12-18-googlebtn', 'fix']]);
  const body = ev.body.join('');
  for (const w of ['ミッション', '交換所', '限定ガチャ', '特効', '3日間']) assert.ok(body.includes(w), w);
});

test('お知らせ: その次はセーブのクラウド化(新機能)、声の録り直し(仕様変更)、キャラ絵の修正(バグ修正)、称号のフレンド表示(新機能)', () => {
  const at = NEWS.findIndex(n => n.id === '2026-12-18-cloudsave');
  const N = NEWS.slice(at);
  assert.equal(N[0].id, '2026-12-18-cloudsave');
  assert.equal(N[0].cat, 'feature');
  assert.ok(N[0].body.some(t => t.includes('名前とパスワード')));
  assert.ok(N[0].body.some(t => t.includes('この端末のデータで遊ぶ') && t.includes('サーバーのデータは使えなくなります')));
  assert.equal(N[1].id, '2026-12-17-voice');
  assert.equal(N[1].cat, 'change');
  assert.equal(N[2].id, '2026-12-17-artfix');
  assert.equal(N[2].cat, 'fix');
  assert.equal(N[3].id, '2026-12-17-title');
  assert.equal(N[3].cat, 'feature');
  assert.ok(N[3].body.some(t => t.includes('フレンド')));
  assert.equal(N[4].id, '2026-12-16-shopprice');
});

// 本番に出したお知らせ(2026-12-24g の時点)。未読は「最後に読んだ id より上」で数えるので、出したものの順は変えず、
// 新しいお知らせは必ず一番上に足す。足すときにこのテストを書き直す必要はない(2026-12-25: 足すたびに先頭の並びを書き直していたのをやめた)
const PUBLISHED = [
  '2026-12-24-ogata-post',
  '2026-12-23-opening',
  '2026-12-23-gacha-reveal',
  '2026-12-23-deep-look',
  '2026-12-23-ltd-tag',
  '2026-12-21-friend-title',
  '2026-12-21-login-bonus',
  '2026-12-20-candy-exchange',
  '2026-12-20-shop-tabs',
  '2026-12-20-bd-gacha',
  '2026-12-20-bd-naoto',
  '2026-12-20-google',
  '2026-12-20-feedback',
  '2026-12-20-friends',
  '2026-12-20-badge',
  '2026-12-20-tempo',
  '2026-12-20-event-w1',
  '2026-12-19-boot',
  '2026-12-19-fix',
  '2026-12-19-fx',
  '2026-12-19-ui',
  '2026-12-19-tempo',
  '2026-12-18-text',
  '2026-12-18-cpu-fixed',
  '2026-12-18-quickgrow',
  '2026-12-18-tower',
  '2026-12-18-deepstat',
  '2026-12-18-offline',
  '2026-12-18-shoptabs',
  '2026-12-18-combodetail',
  '2026-12-18-googlebtn',
  '2026-12-18-cloudsave',
  '2026-12-17-voice',
  '2026-12-17-artfix',
  '2026-12-17-title',
  '2026-12-16-shopprice',
  '2026-12-16-shop',
  '2026-12-16-balance',
  '2026-12-16-ui',
  '2026-12-15-upgrade',
  '2026-12-15-menu',
  '2026-12-15-friendfix',
  '2026-12-15-ui',
  '2026-12-15-combo',
  '2026-12-15-small',
  '2026-12-14-friends',
];
test('お知らせ: 本番に出したものは順を変えず、新しいものは一番上だけに足す', () => {
  const tail = NEWS.slice(NEWS.length - PUBLISHED.length).map(n => n.id);
  assert.deepEqual(tail, PUBLISHED);
  const added = NEWS.slice(0, NEWS.length - PUBLISHED.length);
  for (const n of added) assert.ok(n.date >= '2026-12-24', n.id);
});
