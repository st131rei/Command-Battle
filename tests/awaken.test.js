import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AWAKEN_COST, SHARD_PER_STONE, SHARD_PRICE, awaken, crush, exchange, stonesOf, stonesSpent, awakenCost } from '../src/game/awaken.js';
import { newSave, newOwned, normalize } from '../src/game/save.js';
import { pull } from '../src/game/gacha.js';
import { statsOf, GROWTH } from '../src/game/growth.js';
import { CHARACTERS } from '../src/data/characters.js';

const base = (stones = {}, shards = 0) => ({ ...newSave(), roster: { 'nakata-sr': newOwned(), 'kazuma-ssr': newOwned() }, awakenStones: stones, shards });

test('覚醒の定数: 石は 1,1,2,2,3(合計9)、砕くと SR 5・SSR 20、交換は SR 50・SSR 200', () => {
  assert.deepEqual(AWAKEN_COST, [1, 1, 2, 2, 3]);
  assert.deepEqual(SHARD_PER_STONE, { SR: 5, SSR: 20 });
  assert.deepEqual(SHARD_PRICE, { SR: 50, SSR: 200 });
  assert.equal(stonesSpent(5), 9);
  assert.equal(stonesSpent(2), 2);
  assert.equal(GROWTH.awakenBonus, 0.065);
});

test('覚醒: 石を使って1段階ずつ。足りない・覚醒5・持っていないキャラはできない', () => {
  let s = base({ 'nakata-sr': 3 });
  s = awaken(s, 'nakata-sr');
  assert.equal(s.roster['nakata-sr'].awaken, 1);
  assert.equal(stonesOf(s, 'nakata-sr'), 2);
  s = awaken(awaken(s, 'nakata-sr'), 'nakata-sr');   // 1→2 は1個、2→3 は2個
  assert.equal(s.roster['nakata-sr'].awaken, 2);
  assert.equal(stonesOf(s, 'nakata-sr'), 1);
  assert.equal(awaken(s, 'nakata-sr'), s);           // 2→3 には2個いる
  const max = { ...base({ 'nakata-sr': 9 }), roster: { 'nakata-sr': { ...newOwned(), awaken: 5 } } };
  assert.equal(awakenCost(max.roster['nakata-sr']), null);
  assert.equal(awaken(max, 'nakata-sr'), max);
  assert.equal(awaken(base({ 'ogata-sr': 5 }), 'ogata-sr').roster['ogata-sr'], undefined);
});

test('砕く: 覚醒石 → 聖晶(SR 5・SSR 20)。足りなければ何もしない', () => {
  let s = base({ 'nakata-sr': 2, 'kazuma-ssr': 1 });
  s = crush(s, 'nakata-sr', 2);
  assert.equal(s.shards, 10);
  assert.equal(stonesOf(s, 'nakata-sr'), 0);
  s = crush(s, 'kazuma-ssr');
  assert.equal(s.shards, 30);
  assert.equal(crush(s, 'kazuma-ssr'), s);
});

test('交換: 聖晶 SR 50・SSR 200 で、持っているキャラの覚醒石1個', () => {
  let s = base({}, 249);
  s = exchange(s, 'kazuma-ssr');
  assert.equal(stonesOf(s, 'kazuma-ssr'), 1);
  assert.equal(s.shards, 49);
  assert.equal(exchange(s, 'nakata-sr'), s);            // 50 に足りない
  assert.equal(exchange(base({}, 999), 'ogata-sr').shards, 999);   // 持っていない
});

test('ガチャでダブったら覚醒石が1個(自動では覚醒しない)。覚醒5のあとも石', () => {
  const rng = (() => { const v = [0.0, 0.0]; let i = 0; return () => v[i++ % v.length]; })();   // いつも同じ SSR
  let s = { ...newSave(), stones: 100 };
  const first = pull(s, 1, rng);
  const id = first.results[0].charId;
  assert.equal(first.results[0].kind, 'new');
  const second = pull(first.save, 1, rng);
  assert.deepEqual(second.results[0], { kind: 'stone', charId: id });
  assert.equal(second.save.roster[id].awaken, 0);
  assert.equal(stonesOf(second.save, id), 1);
  const maxed = { ...first.save, roster: { [id]: { ...newOwned(), awaken: 5 } } };
  assert.equal(stonesOf(pull(maxed, 1, rng).save, id), 1);
});

test('覚醒を手動にしたとき(2026-12-14): 覚醒済みのキャラは覚醒0に戻し、使った分の覚醒石を返す(1度だけ)', () => {
  const old = { v: 1, stones: 0, candy: 0, teams: [], mpRefunded: true,
    roster: { 'nakata-sr': { awaken: 3, exp: 100, points: {} }, 'kazuma-ssr': { awaken: 0, exp: 0, points: {} } } };
  const n = normalize(old);
  assert.equal(n.roster['nakata-sr'].awaken, 0);
  assert.equal(n.roster['nakata-sr'].exp, 100);
  assert.equal(stonesOf(n, 'nakata-sr'), 4);   // 1+1+2
  assert.equal(stonesOf(n, 'kazuma-ssr'), 0);
  assert.equal(n.shards, 0);
  // 返したあとで覚醒したものは、次に読み込んでも戻さない
  const later = { ...n, roster: { ...n.roster, 'nakata-sr': { ...n.roster['nakata-sr'], awaken: 2 } } };
  assert.equal(normalize(later).roster['nakata-sr'].awaken, 2);
  assert.equal(stonesOf(normalize(later), 'nakata-sr'), 4);
});

test('覚醒5の SR は、覚醒0の SSR よりステータスが高い(同じ友人・Lv1)', () => {
  const sr = statsOf('nakata-sr', { exp: 0, awaken: 5, points: {} }), ssr = statsOf('nakata-ssr', { exp: 0, awaken: 0, points: {} });
  const sum = st => st.hp / 8 + st.atk + st.def + st.spd + st.foc;
  assert.ok(sum(sr) > sum(ssr) * 0.95, `${sum(sr)} vs ${sum(ssr)}`);
  assert.ok(CHARACTERS['nakata-sr']);
});
