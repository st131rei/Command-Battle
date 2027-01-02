import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostRoom, joinRoom, iceConfig } from '../src/net/peer.js';

// PeerJS の代わり。on で登録し、emit で発火させる
class Emitter {
  constructor() { this.h = {}; }
  on(ev, fn) { (this.h[ev] ||= []).push(fn); }
  emit(ev, ...a) { for (const fn of this.h[ev] || []) fn(...a); }
}
class FakeConn extends Emitter {
  constructor() { super(); this.open = false; this.sent = []; this.closed = false; }
  send(m) { this.sent.push(m); }
  close() { this.closed = true; }
  doOpen() { this.open = true; this.emit('open'); }
}
class FakePeer extends Emitter {
  constructor(id) { super(); this.id = id; this.destroyed = false; this.reconnects = 0; FakePeer.all.push(this); }
  destroy() { this.destroyed = true; }
  reconnect() { this.reconnects++; }
  connect() { this.conn = new FakeConn(); return this.conn; }
}
FakePeer.all = [];
globalThis.window = { Peer: FakePeer };

function setup() {
  FakePeer.all = [];
  const calls = { close: [], open: 0 };
  return calls;
}

test('ホスト: 開く前に失敗した接続では部屋を閉じず、次の接続を受け入れる', () => {
  const calls = setup();
  const room = hostRoom({ ice: {}, onOpen: () => calls.open++, onData() {}, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  const c1 = new FakeConn();
  peer.emit('connection', c1);
  c1.emit('error');
  assert.deepEqual(calls.close, []);
  assert.equal(peer.destroyed, false);
  const c2 = new FakeConn();
  peer.emit('connection', c2);
  assert.equal(c2.closed, false);
  c2.doOpen();
  assert.equal(calls.open, 1);
  room.started();   // 対戦が始まった後に切れたら部屋を閉じる
  c2.emit('close');
  assert.deepEqual(calls.close, ['closed']);
  assert.equal(peer.destroyed, true);
  room.close();
});

test('ホスト: 待っている間にシグナリングが切れたら、部屋を閉じずにつなぎ直す', () => {
  const calls = setup();
  hostRoom({ ice: {}, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  peer.emit('error', { type: 'network' });
  peer.emit('disconnected');
  assert.deepEqual(calls.close, []);
  assert.equal(peer.destroyed, false);
  assert.equal(peer.reconnects, 1);
});

test('ホスト: 対戦中のシグナリングの切断では対戦を終わらせない', () => {
  const calls = setup();
  const room = hostRoom({ ice: {}, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  const c = new FakeConn();
  peer.emit('connection', c);
  c.doOpen();
  room.started();
  peer.emit('error', { type: 'network' });
  peer.emit('error', { type: 'server-error' });
  peer.emit('disconnected');
  assert.deepEqual(calls.close, []);
  assert.equal(c.closed, false);
  c.emit('close');
  assert.deepEqual(calls.close, ['closed']);
});

test('ゲスト: 対戦中のシグナリングの切断では対戦を終わらせない', () => {
  const calls = setup();
  joinRoom('AB2C', { ice: {}, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  peer.conn.doOpen();
  peer.emit('error', { type: 'network' });
  peer.emit('disconnected');
  assert.deepEqual(calls.close, []);
  peer.conn.emit('close');
  assert.deepEqual(calls.close, ['closed']);
});

test('ゲスト: 部屋が無いときは peer-unavailable で閉じる', () => {
  const calls = setup();
  joinRoom('AB2C', { ice: {}, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  peer.emit('error', { type: 'peer-unavailable' });
  assert.deepEqual(calls.close, ['peer-unavailable']);
  assert.equal(peer.destroyed, true);
});

test('ホスト: 部屋ができる前のエラーは失敗として閉じる', () => {
  const calls = setup();
  hostRoom({ ice: {}, onClose: w => calls.close.push(w) });
  FakePeer.all[0].emit('error', { type: 'server-error' });
  assert.deepEqual(calls.close, ['server-error']);
});

test('ホスト: 開きかけの接続があっても、新しい接続を受け入れる', () => {
  const calls = setup();
  hostRoom({ ice: {}, onOpen: () => calls.open++, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  const c1 = new FakeConn();
  peer.emit('connection', c1);
  const c2 = new FakeConn();
  peer.emit('connection', c2);
  assert.equal(c1.closed, true);
  c2.doOpen();
  assert.equal(calls.open, 1);
  const c3 = new FakeConn();
  peer.emit('connection', c3);
  assert.equal(c3.closed, true);   // 対戦中の3人目は断る
  c2.emit('close');
});

test('見直し: 対戦が始まる前に入って抜けた人がいても、部屋は残る', () => {
  const calls = setup();
  hostRoom({ ice: {}, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  const c = new FakeConn();
  peer.emit('connection', c);
  c.doOpen();
  c.emit('close');
  assert.deepEqual(calls.close, []);
  assert.equal(peer.destroyed, false);
  const c2 = new FakeConn();
  peer.emit('connection', c2);
  assert.equal(c2.closed, false);
});

const wait = ms => new Promise(r => setTimeout(r, ms));

test('見直し: 対戦が始まる前にホストがやめたら、つながっていても部屋(peer)を閉じる', async () => {
  const calls = setup();
  const room = hostRoom({ ice: {}, onOpen: () => calls.open++, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  const c = new FakeConn();
  peer.emit('connection', c);
  c.doOpen();
  room.close();
  await wait(150);
  assert.equal(c.closed, true);
  assert.equal(peer.destroyed, true);
  const c2 = new FakeConn();
  peer.emit('connection', c2);
  c2.doOpen();
  assert.equal(calls.open, 1);   // 閉じた後に来た人は受け付けない
});

test('見直し: シグナリングにつなぎ直しても、同じ部屋コードの onCode は1回だけ', () => {
  setup();
  const codes = [];
  hostRoom({ ice: {}, onCode: c => codes.push(c) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  peer.emit('disconnected');
  peer.emit('open');
  assert.equal(codes.length, 1);
  assert.equal(peer.reconnects, 1);
});

test('見直し: 部屋コードが使われていて作り直したときは、新しいコードで onCode を呼ぶ', () => {
  setup();
  const codes = [];
  hostRoom({ ice: {}, onCode: c => codes.push(c) });
  FakePeer.all[0].emit('error', { type: 'unavailable-id' });
  FakePeer.all[1].emit('open');
  assert.equal(codes.length, 1);
  assert.equal(FakePeer.all[0].destroyed, true);
});

test('見直し: TURN の設定サーバーが返事をしないときは、時間切れで STUN に戻る', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = (url, { signal } = {}) => new Promise((_, no) => signal?.addEventListener('abort', () => no(new Error('abort'))));
  try {
    const ice = await iceConfig({ app: 'a', key: 'k' }, 20);
    assert.deepEqual(ice.iceServers.map(s => s.urls), ['stun:stun.l.google.com:19302']);
  } finally { globalThis.fetch = orig; }
});

test('TURN の設定が読めたら、それを使う', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ urls: 'turn:x' }] });
  try {
    assert.deepEqual(await iceConfig({ app: 'a', key: 'k' }, 20), { iceServers: [{ urls: 'turn:x' }] });
  } finally { globalThis.fetch = orig; }
});

test('見直し: 版違いで断った接続は少し後に切り、部屋は残して次の人を受け付ける', async () => {
  const calls = setup();
  const room = hostRoom({ ice: {}, onOpen: () => calls.open++, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  const c = new FakeConn();
  peer.emit('connection', c);
  c.doOpen();
  room.send({ t: 'error', reason: 'version' });
  room.reject(20);
  assert.equal(c.closed, false);   // 断りの知らせが届くまで待つ
  await wait(60);
  assert.equal(c.closed, true);
  assert.equal(peer.destroyed, false);
  assert.deepEqual(calls.close, []);
  const c2 = new FakeConn();
  peer.emit('connection', c2);
  c2.doOpen();
  assert.equal(c2.closed, false);
  assert.equal(calls.open, 2);
  room.close();
  await wait(150);
  assert.equal(peer.destroyed, true);
});

test('ゲスト: 決まった時間つながらなければ connect-timeout で閉じる(「接続しています…」で止まらない)', async () => {
  const calls = setup();
  joinRoom('AB2C', { ice: {}, openTimeoutMs: 20, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  await new Promise(r => setTimeout(r, 40));
  assert.deepEqual(calls.close, ['connect-timeout']);
  assert.equal(peer.destroyed, true);
});

test('ゲスト: 時間内につながれば、時間切れにしない', async () => {
  const calls = setup();
  joinRoom('AB2C', { ice: {}, openTimeoutMs: 20, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  peer.conn.doOpen();
  await new Promise(r => setTimeout(r, 40));
  assert.deepEqual(calls.close, []);
  peer.conn.emit('close');
});

test('ホスト: 対戦の前に相手の接続がなくなると onDrop を呼び、部屋は残す', () => {
  const calls = setup();
  let drops = 0;
  hostRoom({ ice: {}, onDrop: () => drops++, onClose: w => calls.close.push(w) });
  const peer = FakePeer.all[0];
  peer.emit('open');
  const c = new FakeConn();
  peer.emit('connection', c);
  c.doOpen();
  c.emit('close');
  assert.equal(drops, 1);
  assert.deepEqual(calls.close, []);
  assert.equal(peer.destroyed, false);
});

test('受信が止まっても15秒までは切らない。この端末が止まっていた後は、戻ってすぐには切らない', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const step = ms => { for (let i = 0; i < ms / 1000; i++) t.mock.timers.tick(1000); };
  const calls = setup();
  const room = hostRoom({ ice: {}, onOpen() {}, onData() {}, onClose: w => calls.close.push(w) });
  const conn = new FakeConn();
  FakePeer.all[0].emit('connection', conn);
  conn.doOpen();
  room.started();
  step(14000);
  assert.deepEqual(calls.close, []);
  step(2000);
  assert.deepEqual(calls.close, ['timeout']);

  const calls2 = setup();
  const room2 = hostRoom({ ice: {}, onOpen() {}, onData() {}, onClose: w => calls2.close.push(w) });
  const c2 = new FakeConn();
  FakePeer.all[0].emit('connection', c2);
  c2.doOpen();
  room2.started();
  t.mock.timers.setTime(Date.now() + 60000);   // 画面が消えていて、タイマーが1分止まっていた
  t.mock.timers.tick(1000);
  assert.deepEqual(calls2.close, []);
  c2.emit('data', { t: 'pong', at: 0 });
  step(14000);
  assert.deepEqual(calls2.close, []);
});
