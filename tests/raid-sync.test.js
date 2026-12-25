import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, DAY, jst } from '../src/data/events.js';
import { newSave } from '../src/game/save.js';
import { evSave, putEv } from '../src/game/event.js';
import { nextSend, flushRaid } from '../src/game/raid-sync.js';

const EV = { ...EVENTS.find(e => e.id === 'dog1'), start: jst(2027, 1, 10) };
const NOW = EV.start + DAY;
const profile = { name: 'あ', pub: {}, code: 'ABC' };
function env(pending, lastSent = 0, fail = false) {
  let save = putEv(newSave(), EV, { ...evSave(newSave(), EV), pendingDamage: pending, raidDamage: pending, lastSent });
  const sent = [];
  const fb = { raidAdd: async (id, p, d) => { if (fail) throw new Error('x'); sent.push([id, d]); } };
  return { getSave: () => save, setSave: s => { save = s; return { ok: true }; }, fb, ev: EV, profile, sent, st: () => evSave(save, EV) };
}

test('nextSend: 送る量は maxPerWrite まで、30秒たっていなければ待つ', () => {
  assert.deepEqual(nextSend({ pendingDamage: 100, lastSent: 0 }, NOW, EV), { delta: 100, wait: 0 });
  assert.deepEqual(nextSend({ pendingDamage: 80000, lastSent: 0 }, NOW, EV), { delta: EV.raid.maxPerWrite, wait: 0 });
  assert.deepEqual(nextSend({ pendingDamage: 100, lastSent: NOW - 10000 }, NOW, EV), { delta: 100, wait: 20000 });
  assert.deepEqual(nextSend({ pendingDamage: 0, lastSent: 0 }, NOW, EV), { delta: 0, wait: 0 });
});

test('flushRaid: 送れたら pending が減り、lastSent を記録', async () => {
  const e = env(1234);
  assert.equal(await flushRaid({ ...e, now: NOW }), 'sent');
  assert.deepEqual(e.sent, [['dog1', 1234]]);
  assert.deepEqual([e.st().pendingDamage, e.st().lastSent, e.st().raidDamage], [0, NOW, 1234]);
  assert.equal(await flushRaid({ ...e, now: NOW + 60000 }), 'none');
});

test('flushRaid: maxPerWrite を超える分は残る', async () => {
  const e = env(80000);
  assert.equal(await flushRaid({ ...e, now: NOW }), 'sent');
  assert.equal(e.st().pendingDamage, 80000 - EV.raid.maxPerWrite);
});

test('flushRaid: 失敗したら pending はそのまま error', async () => {
  const e = env(500, 0, true);
  assert.equal(await flushRaid({ ...e, now: NOW }), 'error');
  assert.equal(e.st().pendingDamage, 500);
});

test('flushRaid: 30秒たっていなければ wait', async () => {
  const e = env(500, NOW - 1000);
  assert.equal(await flushRaid({ ...e, now: NOW }), 'wait');
  assert.deepEqual(e.sent, []);
});

test('flushRaid: 開催が終わっていたら pending を捨てて closed', async () => {
  const e = env(500);
  assert.equal(await flushRaid({ ...e, now: EV.start + EV.days * DAY + 1 }), 'closed');
  assert.equal(e.st().pendingDamage, 0);
  assert.deepEqual(e.sent, []);
});
