import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOME_LINES, homeCharId, pickLine, homeVoiceCue } from '../src/game/home.js';
import { CHARACTERS } from '../src/data/characters.js';
import { newSave } from '../src/game/save.js';

const shown = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
const own = () => ({ awaken: 0, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } });

test('ホームのセリフ: 隠しでない友人ごとに5行、空なし', () => {
  const friends = [...new Set(shown.map(id => CHARACTERS[id].friend))].sort();
  assert.deepEqual(Object.keys(HOME_LINES).sort(), friends);
  for (const f of friends) {
    assert.equal(HOME_LINES[f].length, 5, f);
    assert.ok(HOME_LINES[f].every(t => typeof t === 'string' && t.trim()), f);
  }
});

test('ホームのセリフ: docs/voice/home-lines.md の表と同じ文字', () => {
  const md = readFileSync(new URL('../docs/voice/home-lines.md', import.meta.url), 'utf8');
  const fromMd = {};
  let cur = null;
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^## .*\(フォルダ: (\w+)\)/);
    if (h) { cur = h[1]; fromMd[cur] = []; continue; }
    const r = line.match(/^\| home(\d)\.mp3 \| (.+?) \|$/);
    if (r && cur) fromMd[cur][Number(r[1]) - 1] = r[2];
  }
  assert.deepEqual(fromMd, HOME_LINES);
});

test('ホームのキャラ: プロフィールのアイコンがあればそのキャラ', () => {
  const s = { ...newSave(), profile: { ...newSave().profile, icon: 'nakata-ssr' } };
  assert.equal(homeCharId(s, () => 0.99), 'nakata-ssr');
});

test('ホームのキャラ: アイコンが隠しキャラ・知らない id なら手持ちから', () => {
  for (const icon of ['p1-sr', 'nobody']) {
    const s = { ...newSave(), profile: { ...newSave().profile, icon }, roster: { 'ogata-sr': own() } };
    assert.equal(homeCharId(s, () => 0.5), 'ogata-sr');
  }
});

test('ホームのキャラ: 手持ちの隠しキャラは選ばない・手持ちが空なら隠しでない全キャラから', () => {
  const s = { ...newSave(), roster: { 'p1-sr': own() } };
  assert.equal(homeCharId(s, () => 0), shown[0]);
  assert.equal(homeCharId({ ...newSave(), roster: {} }, () => 0.9999), shown[shown.length - 1]);
});

test('セリフの番号: 前と違う番号・範囲内', () => {
  assert.notEqual(pickLine(5, 2, () => 0.5), 2);
  assert.equal(pickLine(5, -1, () => 0), 0);
  assert.equal(pickLine(1, 0, Math.random), 0);
  for (let i = 0; i < 1000; i++) {
    const prev = i % 5, n = pickLine(5, prev);
    assert.ok(n >= 0 && n < 5 && n !== prev);
  }
});

test('ホームの声の名前', () => {
  assert.equal(homeVoiceCue(0), 'home1');
  assert.equal(homeVoiceCue(4), 'home5');
});
