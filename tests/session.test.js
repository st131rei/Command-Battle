import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TURN_MS, createSession, submit, tick, remainingMs } from '../src/battle/session.js';
import { getUnit } from '../src/battle/state.js';
import { makeRng } from '../src/battle/rng.js';
import { battle } from './helpers.js';

const actionsOf = (events, side) => events.filter(e => e.type === 'action' && e.actor.startsWith(side));
const aCmds = { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' } };

test('両側が出したら締切前でもその場で処理される', () => {
  let s = createSession(battle(), 0, makeRng(1));
  let r = submit(s, 'A', aCmds, 1000);
  assert.equal(r.result, null);
  r = submit(r.session, 'B', {}, 2000);
  assert.ok(r.result);
  assert.equal(r.session.turn, 2);
  assert.equal(r.session.state.turn, 2);
  assert.equal(r.session.deadline, 2000 + TURN_MS);
});

test('片側だけでは処理されない。締切で処理され、未提出側は技1', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', aCmds, 1000).session;
  assert.equal(tick(s, TURN_MS - 1).result, null);
  const r = tick(s, TURN_MS);
  assert.ok(r.result);
  const b = actionsOf(r.result.events, 'B');
  assert.ok(b.length > 0);
  for (const e of b) assert.equal(e.skillIndex, 0);
});

test('選び終えたキャラの選択は時間切れでも活かされる', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', { A0: { skill: 1, target: null } }, 1000).session;   // guard
  const r = tick(s, TURN_MS);
  const a0 = r.result.events.find(e => e.type === 'action' && e.actor === 'A0');
  assert.equal(a0.skillIndex, 1);
});

test('同じ側の2回目の submit は無視', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', { A0: { skill: 1, target: null } }, 1000).session;
  s = submit(s, 'A', aCmds, 2000).session;
  const r = tick(s, TURN_MS);
  assert.equal(r.result.events.find(e => e.type === 'action' && e.actor === 'A0').skillIndex, 1);
});

test('前のターンの番号付き submit は無視', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', aCmds, 0).session;
  s = submit(s, 'B', {}, 0).session;          // turn 2 へ
  const r = submit(s, 'B', {}, 10, 1);        // 遅れて届いた turn 1 のもの
  assert.equal(r.session.submitted.B, null);
  assert.equal(r.result, null);
});

test('処理は1回だけ: 締切後に submit が来ても二重にならない', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', aCmds, 0).session;
  const t = tick(s, TURN_MS);
  assert.ok(t.result);
  const late = submit(t.session, 'B', {}, TURN_MS, 1);
  assert.equal(late.result, null);
  assert.equal(late.session.turn, 2);
});

test('決着後は tick も submit も何もしない', () => {
  const b = battle();
  for (const id of ['B0', 'B1', 'B2']) getUnit(b, id).hp = 1;
  let s = createSession(b, 0, makeRng(1));
  const r = tick(s, TURN_MS);
  assert.ok(r.session.state.winner);
  assert.equal(r.session.deadline, Infinity);
  assert.equal(tick(r.session, TURN_MS * 5).result, null);
  assert.equal(submit(r.session, 'A', aCmds, TURN_MS * 5).result, null);
});

test('remainingMs は0で止まる', () => {
  const s = createSession(battle(), 1000, makeRng(1));
  assert.equal(remainingMs(s, 1000), TURN_MS);
  assert.equal(remainingMs(s, 1000 + TURN_MS + 5000), 0);
});

test('処理後は submitted が空に戻る', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', aCmds, 0).session;
  const r = submit(s, 'B', {}, 0);
  assert.deepEqual(r.session.submitted, { A: null, B: null });
});

test('ゲストが A 側のユニットに出した命令は使われない', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', { A0: { skill: 1, target: null } }, 0).session;
  const r = submit(s, 'B', { A1: { skill: 1, target: null } }, 0);
  assert.equal(r.result.events.find(e => e.type === 'action' && e.actor === 'A1').skillIndex, 0);
});

import { restartTimer } from '../src/battle/session.js';

test('restartTimer: 締切を now + 1分 に置き直す(決着後は Infinity のまま)', () => {
  const s = createSession(battle(), 0, makeRng(1));
  assert.equal(restartTimer(s, 5000).deadline, 5000 + TURN_MS);
  const done = { ...s, state: { ...s.state, winner: 'A' }, deadline: Infinity };
  assert.equal(restartTimer(done, 5000).deadline, Infinity);
});

test('締切で未提出の側は fallback(選びかけのコマンド)を使う', () => {
  const s = createSession(battle(), 0, makeRng(1));
  const r = tick(s, TURN_MS, { A: { A0: { skill: 1, target: null } } });
  const a0 = r.result.events.find(e => e.type === 'action' && e.actor === 'A0');
  const a1 = r.result.events.find(e => e.type === 'action' && e.actor === 'A1');
  assert.equal(a0.skillIndex, 1);
  assert.equal(a1.skillIndex, 0);
});

test('提出済みの側は fallback より提出したものを使う', () => {
  let s = createSession(battle(), 0, makeRng(1));
  s = submit(s, 'A', { A0: { skill: 1, target: null } }, 0).session;
  const r = tick(s, TURN_MS, { A: { A0: { skill: 0, target: 'B0' } } });
  assert.equal(r.result.events.find(e => e.type === 'action' && e.actor === 'A0').skillIndex, 1);
});

test('TURN_MS は 180 秒', () => assert.equal(TURN_MS, 180000));
