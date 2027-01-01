import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFriendCode, normalizeFriendCode, formatCode, cleanName, pairId, isOnline, lastSeenText, friendOrder, inviteFresh, inviteStale, winnerUid, CODE_CHARS, ONLINE_MS, INVITE_MS, INVITE_DROP_MS } from '../src/game/friends.js';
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

test('勝者の uid', () => {
  assert.equal(winnerUid('A', { A: 'me', B: 'you' }), 'me');
  assert.equal(winnerUid('draw', { A: 'me', B: 'you' }), '');
});

test('見直し: 未来の申し込みは無効', () => {
  assert.ok(!inviteFresh({ state: 'wait', at: 9e15 }, 0));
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

test('一覧は seen の新しい順、同じなら最終ログイン順、承認待ちは最後', () => {
  const now = 1800000000000;
  const rows = [{ pending: true }, {}, { last: now - 10800000 }, { seen: now }, { last: now - 60000 }];
  assert.deepEqual([...rows].sort(friendOrder), [rows[3], rows[4], rows[2], rows[1], rows[0]]);
});

test('見直し: 受けた側で申し込みを消すのは、時計のずれを見込んで十分古いものだけ', () => {
  assert.ok(!inviteStale({ at: 0 }, INVITE_MS + 1));   // 表示の期限は過ぎても、すぐには消さない(送った人の時計が遅れているだけかもしれない)
  assert.ok(!inviteStale({ at: 0 }, INVITE_DROP_MS));
  assert.ok(inviteStale({ at: 0 }, INVITE_DROP_MS + 1));
  assert.ok(inviteStale({}, 0));
  assert.ok(INVITE_DROP_MS >= 10 * INVITE_MS);
});

test('対戦の知らせは古い申し込みを深層なしとして扱い、ありのときだけ明記する', async () => {
  const { inviteNotice } = await import('../src/game/friends.js');
  const text = 'あきさんから対戦の申し込み';
  assert.deepEqual(inviteNotice('あき', {}), { deep: false, text });
  assert.deepEqual(inviteNotice('あき', { deep: true }), { deep: true, text: text + '(深層解放あり)' });
});

test('時刻はサーバーの時刻(Timestamp)でも、前の版の数でも読める', async () => {
  const { toMs } = await import('../src/game/friends.js');
  const ts = ms => ({ toMillis: () => ms });
  assert.equal(toMs(1800000000000), 1800000000000);
  assert.equal(toMs(ts(1800000000123.456)), 1800000000123);   // 整数にする(lastSeenText は整数しか読まない)
  assert.equal(toMs(undefined), 0);
  assert.equal(toMs(null), 0);
  assert.equal(toMs('1800000000000'), 0);
  assert.equal(toMs(NaN), 0);
  const now = 1800000000000;
  // 直した後の形で、申し込みの期限・最終ログインが前と同じに働く
  assert.ok(inviteFresh({ state: 'wait', at: toMs(ts(now - 1000)) }, now));
  assert.ok(!inviteStale({ at: toMs(ts(now - 1000)) }, now));
  assert.ok(inviteStale({ at: toMs(undefined) }, now));
  assert.equal(lastSeenText(toMs(ts(now - 5 * 60000 - 0.5)), now), '5分前');
  assert.ok(isOnline(toMs(ts(now - 1000)), now));
});

test('firestore.rules: フレンド・申請・勝敗・申し込み・ご意見の時刻はサーバーの時刻で確かめる(端末の時計がずれていても断られない)', async () => {
  const { readFileSync } = await import('node:fs');
  const r = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(r, /function stamp\(t\) \{ return t == request\.time \|\| nowish\(t\); \}/);
  const outside = r.split('match /tournaments/{code} {')[0] + r.split('match /invites/{id} {')[1];
  assert.equal([...outside.matchAll(/nowish\(/g)].length, 2, 'nowish は定義と stamp の中だけ');
  for (const block of ['match /friends/{fid}', 'match /requests/{from}', 'match /pairs/{pair}/results/{rid}'])
    assert.match(r.split(block)[1].split('allow update')[0], /stamp\(request\.resource\.data\.at\)/, block);
  assert.match(r.split('match /invites/{id} {')[1], /stamp\(request\.resource\.data\.at\)/);
  assert.match(r, /\(!\('seen' in d\) \|\| seenOk\(d\.seen\)\)/);
  assert.match(r, /\(!\('last' in d\) \|\| seenOk\(d\.last\)\)/);
});
