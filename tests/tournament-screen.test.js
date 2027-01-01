import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchResult, guestResult, liveState, forfeitable, resultsOf, stagesOf, stageName } from '../src/ui/tournament-screen.js';
import { readFileSync } from 'node:fs';
import { makeTourCode, normalizeTourCode } from '../src/net/firebase.js';
import { tourPlan, makeGroups, finalRanks } from '../src/game/tournament.js';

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
