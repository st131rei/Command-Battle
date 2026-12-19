import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFriendCode, normalizeFriendCode, formatCode, cleanName, pairId, isOnline, lastSeenText, defenseOf, validDefense, tally, recordText, inviteFresh, winnerUid, CODE_CHARS, ONLINE_MS, INVITE_MS } from '../src/game/friends.js';
import { newSave, newOwned } from '../src/game/save.js';
import { setTeam } from '../src/game/teams.js';
import { makeRng } from '../src/battle/rng.js';

test('フレンドコード: 8文字・見間違えやすい字なし・入力の正規化', () => {
  const c = makeFriendCode(makeRng(1));
  assert.equal(c.length, 8);
  assert.ok([...c].every(ch => CODE_CHARS.includes(ch)));
  assert.ok(!/[IO01]/.test(CODE_CHARS));
  assert.equal(normalizeFriendCode(' k7q2-m9xa '), 'K7Q2M9XA');
  assert.equal(normalizeFriendCode('K7Q2M9X'), '');
  assert.equal(normalizeFriendCode('K7Q2M9XO'), '');
  assert.equal(formatCode('K7Q2M9XA'), 'K7Q2-M9XA');
});

test('名前は空白を詰めて12文字まで。pairId は順番によらない', () => {
  assert.equal(cleanName('  た  ろう  '), 'た ろう');
  assert.equal(cleanName('あ'.repeat(20)).length, 12);
  assert.equal(pairId('b', 'a'), 'a_b');
  assert.equal(pairId('a', 'b'), 'a_b');
});

test('オンライン・申し込みの有効時間', () => {
  assert.ok(isOnline(1000, 1000 + ONLINE_MS - 1));
  assert.ok(!isOnline(1000, 1000 + ONLINE_MS));
  assert.ok(!isOnline(undefined, 5));
  assert.ok(inviteFresh({ state: 'wait', at: 0 }, INVITE_MS - 1));
  assert.ok(!inviteFresh({ state: 'wait', at: 0 }, INVITE_MS));
  assert.ok(!inviteFresh({ state: 'no', at: 0 }, 1));
});

test('防衛編成は「使う編成」を育成込みで。無ければ null。読んだデータの検査', () => {
  const ids = ['nakata-ssr', 'ogata-sr', 'yamaguchi-sr'];
  let s = { ...newSave(), roster: Object.fromEntries(ids.map(id => [id, newOwned()])) };
  assert.equal(defenseOf(s), null);
  s = setTeam(s, 0, ids);
  const d = defenseOf(s);
  assert.deepEqual(d.fighters.map(f => f.charId), ids);
  assert.ok(d.power > 0);
  assert.ok(validDefense(d));
  assert.ok(!validDefense({ fighters: d.fighters.slice(0, 2) }));
  assert.ok(!validDefense({ fighters: [...d.fighters.slice(0, 2), { charId: 'nobody', stats: d.fighters[0].stats }] }));
  assert.ok(!validDefense({ fighters: [...d.fighters.slice(0, 2), { charId: 'ogata-sr', stats: { hp: 'x' } }] }));
  assert.ok(!validDefense(null));
});

test('勝敗の集計と勝者の uid', () => {
  const t = tally([{ mode: 'rt', winner: 'me' }, { mode: 'rt', winner: 'you' }, { mode: 'team', winner: '' }, { mode: 'team', winner: 'me' }, { mode: 'x', winner: 'me' }, null], 'me');
  assert.deepEqual(t, { rt: { win: 1, lose: 1, draw: 0 }, team: { win: 1, lose: 0, draw: 1 } });
  assert.equal(recordText(t.team), '1勝0敗1分');
  assert.equal(recordText(t.rt), '1勝1敗');
  assert.equal(winnerUid('A', { A: 'me', B: 'you' }), 'me');
  assert.equal(winnerUid('draw', { A: 'me', B: 'you' }), '');
});

test('見直し: 未来の申し込みは無効、理論値を超える編成は使えない', () => {
  assert.ok(!inviteFresh({ state: 'wait', at: 9e15 }, 0));
  const ids = ['nakata-ssr', 'ogata-sr', 'yamaguchi-sr'];
  let s = { ...newSave(), roster: Object.fromEntries(ids.map(id => [id, newOwned()])) };
  const d = defenseOf(setTeam(s, 0, ids));
  const big = { ...d, fighters: [{ ...d.fighters[0], stats: { ...d.fighters[0].stats, atk: 1e300 } }, ...d.fighters.slice(1)] };
  assert.ok(!validDefense(big));
  assert.ok(!validDefense({ ...d, power: 'x' }));
  assert.ok(validDefense(d));
});

test('見直し: リアルタイム対戦でも、理論値を超えるステータスははじく', async () => {
  const { knownFighter } = await import('../src/net/host.js');
  const { maxStatsOf } = await import('../src/game/growth.js');
  const m = maxStatsOf('nakata-ssr');
  const ok = { charId: 'nakata-ssr', stats: { hp: m.hp, mp: 50, atk: m.atk, def: m.def, spd: m.spd, foc: m.foc } };
  assert.ok(knownFighter(ok));
  assert.ok(!knownFighter({ ...ok, stats: { ...ok.stats, hp: 1e9 } }));
});

test('最終ログインの表示(2026-12-20)', () => {
  const now = 10 * 24 * 3600 * 1000, m = 60000;
  assert.equal(lastSeenText(undefined, now), '');
  assert.equal(lastSeenText(0, now), '');
  assert.equal(lastSeenText(now - 30 * 1000, now), 'たった今');
  assert.equal(lastSeenText(now - 5 * m, now), '5分前');
  assert.equal(lastSeenText(now - 59 * m, now), '59分前');
  assert.equal(lastSeenText(now - 60 * m, now), '1時間前');
  assert.equal(lastSeenText(now - 23 * 60 * m, now), '23時間前');
  assert.equal(lastSeenText(now - 24 * 60 * m, now), '1日前');
  assert.equal(lastSeenText(now - 3 * 24 * 60 * m, now), '3日前');
});
