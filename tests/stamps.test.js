import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 版の印がそろっていないと、古い CSS や JS が端末に残る(2026-12-19)
test('index.html の CSS と main.js の版の印がそろっている', () => {
  const html = readFileSync('index.html', 'utf8');
  const v = html.match(/src\/main\.js\?v=([0-9a-z]+)/)[1];
  for (const css of ['css/base.css', 'css/parts.css', 'css/screens.css', 'css/tournament.css', 'ui.css']) assert.ok(html.includes(`${css}?v=${v}`), css);
  assert.ok(readFileSync('sw.js', 'utf8').includes(`const VERSION = '${v}'`));
});
