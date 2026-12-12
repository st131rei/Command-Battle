import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, PULL_COST, START_STONES, BATTLE_REWARD,
  newSave, normalize, loadSave, writeSave, exportSave, importSave, addStones,
} from '../src/game/save.js';

const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

test('定数と初期データ', () => {
  assert.equal(SAVE_KEY, 'cb-save');
  assert.equal(PULL_COST, 10);
  assert.equal(START_STONES, 1000);
  assert.equal(BATTLE_REWARD, 100);
  assert.deepEqual(newSave(), { v: 1, stones: 1000, candy: 0, roster: {}, teams: [] });
});

test('normalize: 知らないキャラ・負の石・小数・文字列を直す', () => {
  const s = normalize({
    v: 1, stones: -5, candy: 2.5,
    roster: { 'p1-sr': { awaken: 9, exp: -1 }, zz: { awaken: 1 }, toString: {}, 'p2-ssr': { awaken: 2, exp: 30, affection: 150 } },
    teams: 'x',
  });
  assert.equal(s.stones, START_STONES);
  assert.equal(s.candy, 0);
  assert.deepEqual(Object.keys(s.roster).sort(), ['p1-sr', 'p2-ssr']);
  assert.deepEqual(s.roster['p1-sr'], { awaken: 5, exp: 0, affection: 100 });
  assert.deepEqual(s.roster['p2-ssr'], { awaken: 2, exp: 30, affection: 100 });
  assert.deepEqual(s.teams, []);
  assert.equal(normalize(null), null);
  assert.equal(normalize([]), null);
  assert.equal(normalize('x'), null);
});

test('normalize: 正しい値はそのまま', () => {
  const s = { v: 1, stones: 30, candy: 7, roster: { 'p1-sr': { awaken: 1, exp: 100, affection: 40 } }, teams: [] };
  assert.deepEqual(normalize(s), s);
});

test('loadSave: 保存領域が無い・壊れている・例外でも初期データ', () => {
  assert.deepEqual(loadSave(null), newSave());
  const st = mem(); st.setItem(SAVE_KEY, '{oops');
  assert.deepEqual(loadSave(st), newSave());
  assert.deepEqual(loadSave({ getItem() { throw new Error('denied'); } }), newSave());
  assert.deepEqual(loadSave(mem()), newSave());
});

test('writeSave → loadSave の往復、書けないときは false', () => {
  const st = mem();
  const s = { ...newSave(), stones: 40, candy: 3, roster: { 'p3-ssr': { awaken: 0, exp: 0, affection: 100 } } };
  assert.equal(writeSave(st, s), true);
  assert.deepEqual(loadSave(st), s);
  assert.equal(writeSave({ setItem() { throw new Error('full'); } }, s), false);
  assert.equal(writeSave(null, s), false);
});

test('書き出し → 読み込みの往復', () => {
  const s = { ...newSave(), stones: 70, candy: 12, roster: { 'p1-ssr': { awaken: 3, exp: 300, affection: 88 } } };
  const text = exportSave(s);
  assert.ok(text.startsWith('CB1:'));
  assert.deepEqual(importSave(text), { ok: true, save: s });
  assert.deepEqual(importSave('  ' + text + '\n'), { ok: true, save: s });
});

test('読み込み: 壊れたテキストは ok:false', () => {
  const good = exportSave(newSave());
  for (const bad of ['', 'hello', 'CB1:', 'CB1:@@@@', 'CB1:' + Buffer.from('not json').toString('base64'), 'CB1:' + Buffer.from('[1,2]').toString('base64'), good.slice(0, good.length - 6)]) {
    const r = importSave(bad);
    assert.equal(r.ok, false, bad);
    assert.equal(typeof r.error, 'string');
  }
  assert.equal(importSave(null).ok, false);
});

test('addStones', () => {
  const s = newSave();
  const t = addStones(s, BATTLE_REWARD);
  assert.equal(t.stones, 1100);
  assert.equal(s.stones, 1000);
});
