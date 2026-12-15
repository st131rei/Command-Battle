import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICONS } from '../src/ui/icons.js';

test('アイコン: タブ・ホームで使う9つがそろう', () => {
  for (const n of ['home', 'gacha', 'chara', 'team', 'battle', 'news', 'friends', 'menu', 'close']) {
    assert.ok(typeof ICONS[n] === 'string' && ICONS[n].trim(), n);
  }
});
