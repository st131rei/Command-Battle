import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RATES, DUP_EXP, MAX_AWAKEN, rollOne, pull } from '../src/game/gacha.js';
import { newSave } from '../src/game/save.js';
import { makeRng } from '../src/battle/rng.js';
import { CHARACTERS } from '../src/data/characters.js';

const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };
const rankOf = id => CHARACTERS[id].rank;

test('定数', () => {
  assert.deepEqual(RATES, { SSR: 0.03, SR: 0.10 });
  assert.deepEqual(DUP_EXP, { SR: 100, SSR: 300 });
  assert.equal(MAX_AWAKEN, 5);
});

test('rollOne の境界', () => {
  assert.equal(rankOf(rollOne(seq(0.0299, 0)).charId), 'SSR');
  assert.equal(rankOf(rollOne(seq(0.03, 0)).charId), 'SR');
  assert.equal(rankOf(rollOne(seq(0.1299, 0.99)).charId), 'SR');
  assert.deepEqual(rollOne(seq(0.13, 0)), { kind: 'candy', count: 1 });
  assert.deepEqual(rollOne(seq(0.99, 0.999)), { kind: 'candy', count: 10 });
});

test('1000回の割合が SSR 約3%・SR 約10%', () => {
  const rng = makeRng(42);
  const n = { SSR: 0, SR: 0, candy: 0 };
  for (let i = 0; i < 1000; i++) {
    const r = rollOne(rng);
    n[r.kind === 'candy' ? 'candy' : rankOf(r.charId)]++;
  }
  assert.ok(n.SSR >= 10 && n.SSR <= 60, JSON.stringify(n));
  assert.ok(n.SR >= 60 && n.SR <= 150, JSON.stringify(n));
});

test('石が減り、石が足りなければ何も変わらない', () => {
  const s = newSave();
  const r = pull(s, 10, makeRng(1));
  assert.equal(r.save.stones, 900);
  assert.equal(r.results.length, 10);
  const poor = { ...newSave(), stones: 99 };
  const r2 = pull(poor, 10, makeRng(1));
  assert.equal(r2.save, poor);
  assert.equal(r2.results, null);
  assert.equal(r2.error, 'stones');
  assert.equal(pull(poor, 1, makeRng(1)).save.stones, 89);
  assert.equal(pull({ ...newSave(), stones: 9 }, 1, makeRng(1)).results, null);
});

test('1回か10回しか引けない', () => {
  assert.equal(pull(newSave(), 3, makeRng(1)).results, null);
});

test('新規 → 覚醒1〜5 → 経験値', () => {
  // 0.05 → SR、次の 0 → SR の先頭キャラ
  let s = newSave();
  const kinds = [];
  for (let i = 0; i < 8; i++) {
    const r = pull(s, 1, seq(0.05, 0));
    s = r.save;
    kinds.push(r.results[0]);
  }
  const id = kinds[0].charId;
  assert.equal(rankOf(id), 'SR');
  assert.deepEqual(kinds[0], { kind: 'new', charId: id });
  for (let a = 1; a <= 5; a++) assert.deepEqual(kinds[a], { kind: 'awaken', charId: id, awaken: a });
  assert.deepEqual(kinds[6], { kind: 'exp', charId: id, exp: 100 });
  assert.deepEqual(s.roster[id], { awaken: 5, exp: 200, affection: 100, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } });
});

test('SSR の重複の経験値は 300', () => {
  let s = { ...newSave(), roster: {} };
  const ssr = Object.values(CHARACTERS).find(c => c.rank === 'SSR' && !c.hidden).id;
  s.roster[ssr] = { awaken: 5, exp: 0, affection: 100 };
  const r = pull(s, 1, seq(0.01, 0));
  assert.deepEqual(r.results[0], { kind: 'exp', charId: ssr, exp: 300 });
});

test('10連の中の重複は順に処理され、飴は加算される', () => {
  // SR先頭, 飴3, SR先頭, 飴10, 以降飴1
  const rng = seq(0.05, 0, 0.5, 0.25, 0.05, 0, 0.5, 0.95, 0.5, 0);
  const r = pull(newSave(), 10, rng);
  assert.equal(r.results[0].kind, 'new');
  assert.deepEqual(r.results[1], { kind: 'candy', count: 3 });
  assert.equal(r.results[2].kind, 'awaken');
  assert.equal(r.results[2].awaken, 1);
  assert.deepEqual(r.results[3], { kind: 'candy', count: 10 });
  const candy = r.results.filter(x => x.kind === 'candy').reduce((a, x) => a + x.count, 0);
  assert.equal(r.save.candy, candy);
});

test('元のセーブは書き換えない', () => {
  const s = newSave();
  pull(s, 10, makeRng(3));
  assert.deepEqual(s, newSave());
});

test('ガチャから仮キャラは出ない', () => {
  const rng = makeRng(7);
  for (let i = 0; i < 3000; i++) {
    const r = rollOne(rng);
    if (r.kind === 'char') assert.ok(!CHARACTERS[r.charId].hidden, r.charId);
  }
});
