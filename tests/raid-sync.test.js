import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, DAY, jst } from '../src/data/events.js';
import { newSave } from '../src/game/save.js';
import { evSave, putEv } from '../src/game/event.js';
import { nextSend, flushRaid, SEND_GAP_MS } from '../src/game/raid-sync.js';

const DOG = EVENTS.find(e => e.id === 'dog1');
// 分けて送るしくみの確かめ用に、1回に送れる量を 52000 にする(本番の dog1 は上限なし)
const EV = { ...DOG, start: jst(2027, 1, 10), raid: { ...DOG.raid, maxPerWrite: 52000 } };
const NOW = EV.start + DAY;
const profile = { name: 'あ', pub: {}, code: 'ABC' };
function env(pending, lastSent = 0, fail = false) {
  let save = putEv(newSave(), EV, { ...evSave(newSave(), EV), pendingDamage: pending, raidDamage: pending, lastSent });
  const sent = [];
  const server = { seq: 0 };
  const fb = {
    raidAdd: async (id, p, d, seq) => { if (fail) throw new Error('x'); if (seq !== server.seq + 1) throw new Error('rule'); server.seq = seq; sent.push([id, d]); },
    raidMine: async () => (server.seq ? { damage: 0, seq: server.seq } : null),
  };
  return { getSave: () => save, setSave: s => { save = s; return { ok: true }; }, fb, ev: EV, profile, sent, server, st: () => evSave(save, EV) };
}

test('nextSend: 送る量は maxPerWrite まで、30秒たっていなければ待つ', () => {
  assert.deepEqual(nextSend({ pendingDamage: 100, lastSent: 0 }, NOW, EV), { delta: 100, wait: 0 });
  assert.deepEqual(nextSend({ pendingDamage: 80000, lastSent: 0 }, NOW, EV), { delta: EV.raid.maxPerWrite, wait: 0 });
  assert.deepEqual(nextSend({ pendingDamage: 100, lastSent: NOW - 10000 }, NOW, EV), { delta: 100, wait: SEND_GAP_MS - 10000 });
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

test('flushRaid: 開催が終わっていたら送らずに closed(端末の時計が進んでいるだけかもしれないので捨てない)', async () => {
  const e = env(500);
  assert.equal(await flushRaid({ ...e, now: EV.start + EV.days * DAY + 1 }), 'closed');
  assert.equal(e.st().pendingDamage, 500);
  assert.deepEqual(e.sent, []);
});

test('レビュー: 送れたのにセーブを書く前に閉じても、次に同じ分を二重に足さない', async () => {
  const e = env(5000);
  const crashSave = { ...e, setSave: s => { if (evSave(s, EV).inflight) return e.setSave(s); return { ok: true }; } };   // 送ったあとの書き込みが消えた
  assert.equal(await flushRaid({ ...crashSave, now: NOW }), 'sent');
  assert.equal(e.sent.length, 1);
  assert.equal(e.st().pendingDamage, 5000);   // 端末には残ったまま
  assert.equal(await flushRaid({ ...e, now: NOW + 60000 }), 'sent');
  assert.equal(e.sent.length, 1);   // 2回目は送らず、送れていたことにする
  assert.deepEqual([e.st().pendingDamage, e.st().sentSeq, e.st().inflight], [0, 1, null]);
});
test('レビュー: 断られても(30秒の決まりなど)、まだ足されていなければ同じ番号で送り直す', async () => {
  const e = env(300);
  let once = true;
  const add = e.fb.raidAdd;
  e.fb.raidAdd = async (...a) => { if (once) { once = false; throw new Error('rule'); } return add(...a); };
  assert.equal(await flushRaid({ ...e, now: NOW }), 'error');
  assert.deepEqual([e.st().pendingDamage, e.st().inflight], [300, { seq: 1, delta: 300 }]);
  assert.equal(await flushRaid({ ...e, now: NOW + 60000 }), 'sent');
  assert.deepEqual([e.server.seq, e.st().pendingDamage, e.sent.length], [1, 0, 1]);
});

test('見直し: 送っている途中の量が maxPerWrite を超えていて断られたら、送れる量に分けて送り直す', async () => {
  const max = EV.raid.maxPerWrite;
  const e = env(max + 5000);
  e.setSave(putEv(e.getSave(), EV, { ...e.st(), inflight: { seq: 1, delta: max + 5000 } }));   // 前の決まり(上限が大きかった)で作った途中の分
  const add = e.fb.raidAdd;
  e.fb.raidAdd = async (id, p, d, seq) => { if (d > max) throw new Error('rule'); return add(id, p, d, seq); };
  assert.equal(await flushRaid({ ...e, now: NOW }), 'error');
  assert.deepEqual([e.st().pendingDamage, e.st().inflight], [max + 5000, null]);   // 途中の分は pending に戻す
  assert.equal(await flushRaid({ ...e, now: NOW + 60000 }), 'sent');
  assert.equal(await flushRaid({ ...e, now: NOW + 120000 }), 'sent');
  assert.deepEqual([e.sent.map(s => s[1]), e.st().pendingDamage, e.server.seq], [[max, 5000], 0, 2]);
});

test('まとめ送りを分割しても最高は1回分。古い記録なら0', async () => {
  for (const best of [0, 7500]) {
    const e = env(EV.raid.maxPerWrite + 4000);
    e.setSave(putEv(e.getSave(), EV, { ...e.st(), raidBest: best }));
    const sent = [];
    e.fb.raidAdd = async (id, p, delta, seq, score) => sent.push([delta, score]);
    await flushRaid({ ...e, now: NOW });
    await flushRaid({ ...e, now: e.st().lastSent + SEND_GAP_MS });
    assert.deepEqual(sent, [[EV.raid.maxPerWrite, best], [4000, best]]);
  }
});

test('flushRaid: 別の端末の最高のほうが高くて断られたら、サーバーの最高に合わせて次は送れる', async () => {
  let save = putEv(newSave(), EV, { ...evSave(newSave(), EV), pendingDamage: 500, raidDamage: 500, raidBest: 500, sentSeq: 2 });
  const server = { seq: 2, best: 9000 };
  const fb = {
    raidAdd: async (id, p, d, seq, best) => { if (seq !== server.seq + 1 || best < server.best) throw new Error('rule'); server.seq = seq; server.best = best; },
    raidMine: async () => ({ damage: 0, best: server.best, seq: server.seq }),
  };
  const e = { getSave: () => save, setSave: s => { save = s; return { ok: true }; }, fb, ev: EV, profile };
  assert.equal(await flushRaid({ ...e, now: NOW }), 'error');
  assert.equal(evSave(save, EV).raidBest, 9000);
  assert.equal(await flushRaid({ ...e, now: NOW + SEND_GAP_MS }), 'sent');
  assert.equal(server.seq, 3);
});
