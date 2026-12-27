import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, h } from './fake-dom.js';
import rules from '../src/ui/screens/rules.js';
import news from '../src/ui/screens/news.js';
import items from '../src/ui/screens/items.js';
import { NEWS } from '../src/game/news.js';
import { loadSave, grantCharacter } from '../src/game/save.js';

const ids = (doc, list) => { for (const id of list) doc.body.append(h(doc, 'div', { id })); };

test('ルールブックの画面: 章の札と、1つ目の章の本文を出す', t => {
  const doc = installDom(t);
  ids(doc, ['rb-tabs', 'rb-body']);
  rules.open({}, {});
  assert.ok(doc.getElementById('rb-tabs').children.length > 5);
  assert.equal(doc.getElementById('rb-body').children[0].className, 'gd-h');
  assert.ok(doc.getElementById('rb-body').children[1].textContent.startsWith('・'));
});

test('お知らせの画面: 一覧と1つ目の本文を出し、読んだ印を付ける', t => {
  const doc = installDom(t);
  ids(doc, ['news-tabs', 'news-body', 'news-cats', 'news-badge', 'menu-news-badge']);
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  news.open({}, { storage, audio: { playSe() {} } });
  assert.equal(doc.getElementById('news-tabs').children.length, NEWS.length);
  assert.ok(doc.getElementById('news-body').textContent.includes(NEWS[0].title));
  assert.equal(doc.getElementById('news-badge').hidden, true);
});

test('持ち物の画面: 通貨と覚醒石の一覧を出す', t => {
  const doc = installDom(t);
  ids(doc, ['it-main', 'it-list']);
  const save = { ...grantCharacter(loadSave(null), 'ogata-ssr'), awakenStones: { 'ogata-ssr': 2 } };
  items.open({}, { getSave: () => save });
  assert.ok(doc.getElementById('it-main').children.length >= 5);
  assert.ok(doc.getElementById('it-list').textContent.includes('2個'));
});
