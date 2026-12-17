import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICONS } from '../src/ui/icons.js';

test('アイコン: タブ・ホームで使う9つがそろう', () => {
  for (const n of ['home', 'gacha', 'chara', 'team', 'battle', 'news', 'friends', 'menu', 'close']) {
    assert.ok(typeof ICONS[n] === 'string' && ICONS[n].trim(), n);
  }
});

test('覚醒石の絵: 隠しでない全キャラ分の画像がある', async () => {
  const { existsSync } = await import('node:fs');
  const { CHARACTERS } = await import('../src/data/characters.js');
  const { awakenStoneSrc } = await import('../src/ui/icons.js');
  // 限定キャラ(2026-12-17)の覚醒石は scripts/stone-from-art.ps1 で作った
  for (const id of Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden)) {
    assert.equal(awakenStoneSrc(id), `assets/ui/awaken/${id}.png`);
    assert.ok(existsSync(new URL(`../${awakenStoneSrc(id)}`, import.meta.url)), id);
  }
});
