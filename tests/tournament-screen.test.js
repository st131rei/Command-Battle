import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveState, forfeitable } from '../src/ui/tournament-screen.js';
import { readFileSync } from 'node:fs';
import { makeTourCode, normalizeTourCode } from '../src/net/firebase.js';
import { tourPlan, makeGroups, finalRanks, matchResult, guestResult, resultsOf, stagesOf, stageName } from '../src/game/tournament.js';

const unit = (side, hp, max, alive = hp > 0) => ({ side, hp, alive, stats: { hp: max } });

test('matchResult: 勝者・倒した数・残りHPの%・チーム', () => {
  const state = { winner: 'A', units: [unit('A', 50, 100), unit('A', 0, 100), unit('A', 100, 100), unit('B', 0, 80), unit('B', 0, 80), unit('B', 0, 80)] };
  const r = matchResult(state, { a: 'x', b: 'y' }, ['a1', 'a2', 'a3'], ['b1', 'b2', 'b3']);
  assert.deepEqual(r, { winner: 'x', teams: { x: ['a1', 'a2', 'a3'], y: ['b1', 'b2', 'b3'] }, kills: { x: 3, y: 1 }, hp: { x: 150, y: 0 } });
  assert.equal(matchResult({ ...state, winner: 'draw' }, { a: 'x', b: 'y' }, [], []).winner, '');
  assert.equal(matchResult({ ...state, winner: 'B' }, { a: 'x', b: 'y' }, [], []).winner, 'y');
});

test('大会コード: 6文字・紛らわしい文字なし', () => {
  for (let i = 0; i < 50; i++) { const c = makeTourCode(); assert.match(c, /^[A-HJ-NP-Z2-9]{6}$/); assert.equal(normalizeTourCode(c.toLowerCase()), c); }
  assert.equal(normalizeTourCode('ABC12'), null);
  assert.equal(normalizeTourCode('ABCDE0'), null);
});

test('9人: 段は予選3組 → 決勝 → 順位決定、最後まで順位がつく', () => {
  const uids = Array.from({ length: 9 }, (_, i) => 'u' + i);
  const tour = { seed: 7, groups: makeGroups(uids, 7) };
  const matches = {};
  const play = () => { for (const m of tourPlan(tour, resultsOf(matches))) if (!m.result) matches[m.mid] = { result: { winner: m.a, teams: { [m.a]: [], [m.b]: [] }, kills: { [m.a]: 3, [m.b]: 0 }, hp: { [m.a]: 100, [m.b]: 0 } } }; };
  play();
  play();
  const stages = stagesOf(tourPlan(tour, resultsOf(matches)));
  assert.deepEqual(stages.map(s => s.stage), ['g0', 'g1', 'g2', 'f', 'p2', 'p3']);
  assert.deepEqual(stages.map(s => stageName(s.stage, 3, s.members.length)), ['予選 A組', '予選 B組', '予選 C組', '決勝リーグ', '各組2位リーグ', '各組3位リーグ']);
  assert.equal(new Set(finalRanks(tour, resultsOf(matches))).size, 9);
});

test('guestResult: a の3体は対戦の state から取る(a の端末と同じ結果)', () => {
  const u = (side, charId, hp) => ({ side, charId, hp, alive: hp > 0, stats: { hp: 100 } });
  const state = { winner: 'B', units: [u('A', 'a1', 0), u('A', 'a2', 0), u('A', 'a3', 0), u('B', 'b1', 40), u('B', 'b2', 0), u('B', 'b3', 100)] };
  const m = { a: 'x', b: 'y' };
  assert.deepEqual(guestResult(state, m, ['b1', 'b2', 'b3']), matchResult(state, m, ['a1', 'a2', 'a3'], ['b1', 'b2', 'b3']));
});

test('liveState: 新しい部屋は対戦中、b の新しい待ちは待っています、古いもの・結果のあるものは何も出さない', () => {
  const now = 10 ** 9;
  assert.equal(liveState({ room: 'ABCD', at: now - 1000 }, now), 'playing');
  assert.equal(liveState({ room: 'ABCD', at: now - 60 * 60 * 1000 }, now), '');
  assert.equal(liveState({ waiting: now - 1000, at: now }, now), 'waiting');
  assert.equal(liveState({ room: 'ABCD', at: now, result: { winner: 'x' } }, now), '');
  assert.equal(liveState(undefined, now), '');
});

test('forfeitable: 始められる試合のうち自分の出ない試合だけ。参加者でも主催者でもなければなし', () => {
  const uids = ['a', 'b', 'c', 'd'];
  const t = { owner: 'a', players: { a: 'A', b: 'B', c: 'C', d: 'D' }, seed: 3, groups: [uids] };
  const plan = tourPlan(t, {});
  const f = forfeitable(plan, t, 'c');
  assert.ok(f.length > 0);
  for (const mid of f) { const m = plan.find(x => x.mid === mid); assert.ok(m.a !== 'c' && m.b !== 'c' && m.round === 0); }
  assert.deepEqual(forfeitable(plan, t, 'z'), []);
});

test('firestore.rules: 試合の結果は最初の1回だけ。不戦勝は当事者でない参加者も付けられる', () => {
  const r = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').split('match /tournaments/{code} {')[1].split('match /invites/{id} {')[0];
  assert.ok(r.includes("(resource == null || !('result' in resource.data) || request.resource.data.result == resource.data.result)"));
  assert.ok(r.includes('request.resource.data.result.forfeit == true'));
  assert.ok(r.includes("'waiting'"));
  assert.ok(r.includes('removedKeys()'));
});

// 結果を送る係(M1): 送れなかったら待って送り直す。待ちは重ねない。断られたものは時間では送り直さない
test('makeSender: 失敗したら delay 後に送り直し、待ちは1つだけ。送れたら drop と onDone', async () => {
  const { makeSender } = await import('../src/ui/tournament-screen.js');
  const pending = { m1: { code: 'C' }, m2: { code: 'C' } };
  const timers = [];
  let fail = new Set(['m1', 'm2']);
  const sent = [], done = [];
  const s = makeSender({
    entries: () => Object.entries(pending),
    send: (x, mid) => { sent.push(mid); return fail.has(mid) ? Promise.reject(Object.assign(new Error('x'), { code: 'unavailable' })) : Promise.resolve(mid === 'm2'); },
    drop: mid => { delete pending[mid]; },
    onDone: (mid, x, written) => done.push([mid, written]),
    later: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    cancel: () => {},
  });
  const tick = () => new Promise(r => setTimeout(r, 0));
  s.flush();
  assert.equal(s.active(), true);
  await tick();
  assert.deepEqual(sent, ['m1', 'm2']);
  assert.equal(timers.length, 1);   // 2つ失敗しても待ちは1つ
  assert.equal(timers[0].ms, 5000);
  assert.equal(s.active(), true);    // 待っている間も「送り直しています」
  fail = new Set();
  timers[0].f();
  await tick();
  assert.deepEqual(sent, ['m1', 'm2', 'm1', 'm2']);
  assert.deepEqual(Object.keys(pending), []);
  assert.deepEqual(done, [['m1', false], ['m2', true]]);
  assert.equal(timers.length, 1);
  assert.equal(s.active(), false);
});

test('makeSender: 送っている間は同じ試合を重ねて送らない。permission は時間で送り直さない', async () => {
  const { makeSender } = await import('../src/ui/tournament-screen.js');
  const timers = [];
  let release;
  const sent = [];
  const s = makeSender({
    entries: () => [['m1', {}]],
    send: mid => { sent.push(mid); return new Promise((_, no) => { release = () => no(Object.assign(new Error('x'), { code: 'permission-denied' })); }); },
    drop: () => {},
    later: f => { timers.push(f); return 1; },
    cancel: () => {},
  });
  const tick = () => new Promise(r => setTimeout(r, 0));
  s.flush(); await tick();
  s.flush(); await tick();   // 電波が戻った・見張りが届いた: 送っている間は重ねない
  assert.equal(sent.length, 1);
  release(); await tick();
  assert.equal(timers.length, 0);
  assert.equal(s.active(), false);   // 送り直していないので「送り直しています」は出さない
});

test('sameOutcome: 勝った人と不戦勝かどうかが同じなら同じ決着', async () => {
  const { sameOutcome } = await import('../src/game/tournament.js');
  assert.equal(sameOutcome({ winner: 'x', kills: { x: 3 } }, { winner: 'x', kills: { x: 2 } }), true);
  assert.equal(sameOutcome({ winner: '' }, { winner: '' }), true);
  assert.equal(sameOutcome({ winner: 'x', forfeit: true }, { winner: 'x' }), false);
  assert.equal(sameOutcome({ winner: 'x' }, { winner: 'y' }), false);
  assert.equal(sameOutcome(null, { winner: 'x' }), false);
});

test('lobbyOptions: フレンド対戦と大会の共通の設定。extra で足す・上書きする', async () => {
  const { lobbyOptions, PVP_SPEED } = await import('../src/ui/lobby.js');
  const ctx = { audio: 'au', settings: { speed: 1 }, updateSettings: () => 'u' };
  const o = lobbyOptions(ctx, ['t'], { fixedSpeed: PVP_SPEED, deep: false });
  assert.equal(o.audio, 'au');
  assert.deepEqual(o.team, ['t']);
  assert.equal(o.getSettings(), ctx.settings);
  ctx.settings = { speed: 2 };
  assert.equal(o.getSettings().speed, 2);   // その時の設定を読む
  assert.equal(o.onSettings, ctx.updateSettings);
  assert.equal(o.fixedSpeed, 2);
  assert.equal(lobbyOptions(ctx, [], { audio: null }).audio, null);
});
