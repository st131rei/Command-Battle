import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RATES, MAX_AWAKEN, rollOne, pull, PACK_RATE } from '../src/game/gacha.js';
import { newSave } from '../src/game/save.js';
import { makeRng } from '../src/battle/rng.js';
import { CHARACTERS } from '../src/data/characters.js';

const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };
const rankOf = id => CHARACTERS[id].rank;

test('定数', () => {
  assert.deepEqual(RATES, { SSR: 0.03, SR: 0.10 });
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

test('新規 → ダブるたびに覚醒石(自動では覚醒しない)', () => {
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
  for (let a = 1; a < 8; a++) assert.deepEqual(kinds[a], { kind: 'stone', charId: id });
  assert.deepEqual(s.roster[id], { awaken: 0, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } });
  assert.equal(s.awakenStones[id], 7);
});

test('覚醒5の SSR がダブっても覚醒石', () => {
  let s = { ...newSave(), roster: {} };
  const ssr = Object.values(CHARACTERS).find(c => c.rank === 'SSR' && !c.hidden).id;
  s.roster[ssr] = { awaken: 5, exp: 0 };
  const r = pull(s, 1, seq(0.01, 0));
  assert.deepEqual(r.results[0], { kind: 'stone', charId: ssr });
  assert.equal(r.save.awakenStones[ssr], 1);
});

test('10連の中の重複は順に処理され、飴は加算される', () => {
  // SR先頭, 飴3, SR先頭, 飴10, 以降飴1
  const rng = seq(0.5, 0.05, 0, 0.5, 0.25, 0.05, 0, 0.5, 0.95, 0.5, 0);   // 先頭はウルスラパックの抽選(外れ)
  const r = pull(newSave(), 10, rng);
  assert.equal(r.results[0].kind, 'new');
  assert.deepEqual(r.results[1], { kind: 'candy', count: 3 });
  assert.deepEqual(r.results[2], { kind: 'stone', charId: r.results[0].charId });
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

import { banners, rateTable, PICKUP_SHARE, pickupOrder } from '../src/game/gacha.js';
test('10回引くの10回目は SR 以上確定(SSR 3%・SR 97%)。1〜9回目と1回引くは今までどおり', () => {
  const rng = makeRng(7);
  let s = { ...newSave(), stones: 10 ** 9 };
  for (let n = 0; n < 300; n++) {
    const r = pull(s, 10, rng);
    s = r.save;
    assert.notEqual(r.results[9].kind, 'candy');
  }
  assert.equal(rollOne(seq(0.5, 0), { sure: true }).kind, 'char');
  assert.equal(rankOf(rollOne(seq(0.0299, 0), { sure: true }).charId), 'SSR');
  assert.equal(rankOf(rollOne(seq(0.03, 0), { sure: true }).charId), 'SR');
  assert.equal(rollOne(seq(0.5, 0)).kind, 'candy');
});

test('ピックアップ: SSR が出たら半分はピックアップの SSR。提供割合の合計は100%', () => {
  const b = banners(new Date(2026, 11, 14, 12).getTime());
  assert.deepEqual(b.map(x => x.id), ['pickup', 'standard', 'teacher']);
  const pk = b[0].pickup;
  assert.equal(CHARACTERS[pk].rank, 'SSR');
  assert.deepEqual(rollOne(seq(0.01, PICKUP_SHARE - 0.01), { pickup: pk }), { kind: 'char', charId: pk });
  assert.notEqual(rollOne(seq(0.01, PICKUP_SHARE + 0.01, 0.99), { pickup: pk }).charId, pk);
  const t = rateTable(pk);
  const sum = x => x.chars.reduce((a, c) => a + c.rate, 0) + x.candy;
  assert.ok(Math.abs(sum(t.normal) - 100) < 1e-9 && Math.abs(sum(t.tenth) - 100) < 1e-9);
  assert.ok(Math.abs(t.normal.chars.find(c => c.id === pk).rate - 1.5) < 1e-9);
  assert.ok(Math.abs(rateTable().normal.chars.find(c => c.id === pk).rate - 3 / 9) < 1e-9);
});

test('ピックアップは3日ごとに次の SSR へ。期限は3日目の 23:59', () => {
  const at = (d, h = 12) => banners(new Date(2026, 11, d, h).getTime())[0];
  assert.equal(at(14).pickup, at(16).pickup);
  assert.notEqual(at(16).pickup, at(17).pickup);
  assert.equal(at(17).pickup, pickupOrder()[1]);
  const u = at(14).until;
  assert.deepEqual([u.getMonth(), u.getDate(), u.getHours(), u.getMinutes()], [11, 16, 23, 59]);
  assert.equal(banners(new Date(2026, 11, 14).getTime() + 27 * 86400000)[0].pickup, pickupOrder()[0]);   // 9人で一巡
});

test('ウルスラパック: 10回引くの 0.5% で10枚すべて SSR', () => {
  assert.equal(PACK_RATE, 0.005);   // 2026-12-26 1% から 0.5% に
  const r = pull(newSave(), 10, seq(0.004, 0.5));
  assert.equal(r.pack, true);
  assert.equal(r.results.length, 10);
  assert.ok(r.results.every(x => x.kind !== 'candy' && CHARACTERS[x.charId].rank === 'SSR'));
  const miss = pull(newSave(), 10, seq(0.005, 0.5));
  assert.equal(miss.pack, undefined);
  assert.equal(pull(newSave(), 1, seq(0.005, 0.5)).pack, undefined);   // 1回引くには無い
});

test('提供割合: 10回引くはウルスラパックの分を含める', () => {
  const t = rateTable();
  assert.ok(Math.abs(t.normal.SSR - 3) < 1e-9);
  assert.ok(Math.abs(t.ten.SSR - (0.5 + 0.995 * 3)) < 1e-9);          // 3.485%
  assert.ok(Math.abs(t.tenth.SSR - (0.5 + 0.995 * 3)) < 1e-9);
  assert.ok(Math.abs(t.tenth.SR - 0.995 * 97) < 1e-9);
  for (const x of [t.normal, t.ten, t.tenth]) {
    assert.ok(Math.abs(x.SSR + x.SR + x.candy - 100) < 1e-9);
    assert.ok(Math.abs(x.chars.reduce((a, c) => a + c.rate, 0) - x.SSR - x.SR) < 1e-9);
  }
});

// まつむらピックアップは SSR 3%、その半分がまつむら(2026-12-25 ユーザー指示。2% から戻した)
import { SPECIAL_BANNERS } from '../src/data/banners.js';
test('まつむらピックアップガチャ: SSR 3%、まつむら 1.5%', () => {
  const b = SPECIAL_BANNERS.find(x => x.id === 'pu-matsumura');
  assert.equal(b.ssrRate, 0.03);
  const t = rateTable(b.pickup, null, 0, b.ssrRate).normal;
  assert.ok(Math.abs(t.SSR - 3) < 1e-9);
  assert.ok(Math.abs(t.chars.find(c => c.id === 'matsumura-ssr-dog').rate - 1.5) < 1e-9);
  assert.ok(Math.abs(t.chars.filter(c => CHARACTERS[c.id].rank === 'SSR').reduce((a, c) => a + c.rate, 0) - 3) < 1e-9);
  // 0.035 は SSR でない
  const seq = [0.035, 0.5]; let i = 0;
  assert.notEqual(rollOne(() => seq[i++], { pickup: b.pickup, ssrRate: b.ssrRate }).charId, 'matsumura-ssr-dog');
  i = 0; const s2 = [0.029, 0.1];
  assert.equal(rollOne(() => s2[i++], { pickup: b.pickup, ssrRate: b.ssrRate }).charId, 'matsumura-ssr-dog');
});
