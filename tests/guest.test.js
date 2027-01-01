import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGuest, guestHello, onHost, guestCommands, guestDraft, guestReady, guestRemaining } from '../src/net/guest.js';
import { PROTOCOL } from '../src/net/protocol.js';
import { TURN_MS } from '../src/battle/session.js';

const F = { charId: 'p1-sr', stats: { hp: 1 } };
const team = [F, F, F];
const st = turn => ({ turn, units: [], winner: null });

test('hello にチームとバージョン', () => {
  assert.deepEqual(guestHello(createGuest(team)), { t: 'hello', v: PROTOCOL, team, deep: false });
  assert.equal(guestHello(createGuest(team, { deep: true })).deep, true);
});

test('start で battle になり、画面に start を指示', () => {
  const r = onHost(createGuest(team), { t: 'start', state: st(1) }, 0);
  assert.equal(r.view.phase, 'battle');
  assert.equal(r.view.turn, 1);
  assert.deepEqual(r.show, { type: 'start', state: st(1) });
  assert.equal(r.out, null);
});

test('timer はターンが合うときだけ締切を決める', () => {
  let v = onHost(createGuest(team), { t: 'start', state: st(1) }, 0).view;
  assert.equal(guestRemaining(v, 0), TURN_MS);
  assert.equal(onHost(v, { t: 'timer', turn: 2, ms: 5000 }, 100).view.deadlineAt, Infinity);
  v = onHost(v, { t: 'timer', turn: 1, ms: 50000 }, 100).view;
  assert.equal(v.deadlineAt, 50100);
  assert.equal(guestRemaining(v, 10100), 40000);
  assert.equal(guestRemaining(v, 10 ** 9), 0);
});

test('result でターンが進み、締切が消え、画面に result を指示', () => {
  let v = onHost(createGuest(team), { t: 'start', state: st(1) }, 0).view;
  v = onHost(v, { t: 'timer', turn: 1, ms: 50000 }, 0).view;
  const result = { state: st(2), events: [] };
  const r = onHost(v, { t: 'result', turn: 1, result }, 10);
  assert.equal(r.view.turn, 2);
  assert.equal(r.view.deadlineAt, Infinity);
  assert.equal(r.view.phase, 'battle');
  assert.deepEqual(r.show, { type: 'result', result });
});

test('決着の result で over', () => {
  const v = onHost(createGuest(team), { t: 'start', state: st(1) }, 0).view;
  const r = onHost(v, { t: 'result', turn: 1, result: { state: { ...st(2), winner: 'A' }, events: [] } }, 10);
  assert.equal(r.view.phase, 'over');
});

test('error を画面に指示', () => {
  assert.deepEqual(onHost(createGuest(team), { t: 'error', reason: 'version' }, 0).show, { type: 'error', reason: 'version' });
});

test('cmd / ready にターン番号が付く', () => {
  const v = onHost(createGuest(team), { t: 'start', state: st(3) }, 0).view;
  assert.deepEqual(guestCommands(v, { B0: { skill: 0, target: 'A0' } }), { t: 'cmd', turn: 3, commands: { B0: { skill: 0, target: 'A0' } } });
  assert.deepEqual(guestReady(v), { t: 'ready', turn: 3 });
});

test('下書きは変化したときだけ送る。ターンが変わると同じ内容でも送り直す', () => {
  let v = onHost(createGuest(team), { t: 'start', state: st(1) }, 0).view;
  const c = { B0: { skill: 1, target: null } };
  let r = guestDraft(v, c);
  assert.deepEqual(r.out, { t: 'draft', turn: 1, commands: c });
  r = guestDraft(r.view, { B0: { skill: 1, target: null } });
  assert.equal(r.out, null);
  r = guestDraft(r.view, {});
  assert.deepEqual(r.out, { t: 'draft', turn: 1, commands: {} });
  v = onHost(r.view, { t: 'result', turn: 1, result: { state: st(2), events: [] } }, 0).view;
  assert.deepEqual(guestDraft(v, {}).out, { t: 'draft', turn: 2, commands: {} });
});

test('不正なメッセージは無視', () => {
  const v = createGuest(team);
  for (const bad of [null, { t: 'result', turn: 1 }, { t: 'qq' }]) {
    const r = onHost(v, bad, 0);
    assert.equal(r.view, v);
    assert.equal(r.show, null);
  }
});
