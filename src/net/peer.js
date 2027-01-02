import { makeRoomCode, peerIdOf, validMessage } from './protocol.js';

let loading;
export function loadPeer() {
  if (window.Peer) return Promise.resolve();
  return loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js';
    script.integrity = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
    script.crossOrigin = 'anonymous';
    script.onload = () => window.Peer ? resolve() : reject();
    script.onerror = reject;
    document.head.append(script);
  }).catch(error => { loading = null; throw error; });
}
const STUN = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const PING_MS = 1000;
// 6秒では、スマホで通知を見ただけ・回線が一瞬ゆれただけで切れていた(2027-01-03 大会で多発)
const TIMEOUT_MS = 15000;
const SLEPT_MS = 3000;   // ping の間がこれより空いた = この端末が止まっていた(裏に回った・画面が消えた)
// シグナリングサーバーとの間だけの不調。つながったデータ通信には影響しない
const SIGNAL_ERRORS = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected']);

const ICE_TIMEOUT_MS = 8000;   // TURN の設定サーバーが返事をしなければ、STUN だけでつなぐ(「準備しています…」のまま止まらないように)

export async function iceConfig({ app, key } = {}, timeoutMs = ICE_TIMEOUT_MS) {
  if (!app || !key) return STUN;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`https://${encodeURIComponent(app)}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, { signal: ctrl.signal });
    if (!r.ok) throw new Error(String(r.status));
    const servers = await r.json();
    return Array.isArray(servers) && servers.length ? { iceServers: servers } : STUN;
  } catch {
    return STUN;
  } finally {
    clearTimeout(timer);
  }
}

// 1本のデータ接続を見張る。ping/pong/bye は中で処理し、それ以外の正しいメッセージだけ onData へ
// 開く前に失敗したら onAbort(部屋は残す)、開いた後に切れたら peer ごと閉じて onClose
// keepRoom: 開いた後でも true なら(ホストで対戦がまだ始まっていない)、部屋は残して onAbort
function wire(conn, peer, { onOpen, onData, onClose, onAbort, keepRoom }) {
  let lastRecv = Date.now(), lastTick = 0, timer = null, closed = false, opened = false;
  const end = why => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    try { conn.close(); } catch { /* 無視 */ }
    if (!opened || keepRoom?.()) { onAbort?.(why); return; }
    try { peer.destroy(); } catch { /* 無視 */ }
    onClose?.(why);
  };
  const send = msg => { try { if (conn.open) conn.send(msg); } catch { /* 無視 */ } };
  conn.on('open', () => {
    if (closed) return;
    opened = true;
    lastRecv = lastTick = Date.now();
    timer = setInterval(() => {
      const now = Date.now();
      // 自分が止まっていた後は、相手の返事が届く前に切らない(戻った直後に切れていた)
      if (now - lastTick > SLEPT_MS) lastRecv = Math.max(lastRecv, now - PING_MS);
      lastTick = now;
      send({ t: 'ping', at: now });
      if (now - lastRecv > TIMEOUT_MS) end('timeout');
    }, PING_MS);
    onOpen?.();
  });
  conn.on('data', msg => {
    lastRecv = Date.now();
    if (closed || !validMessage(msg)) return;
    if (msg.t === 'ping') { send({ t: 'pong', at: msg.at }); return; }
    if (msg.t === 'pong') return;
    if (msg.t === 'bye') { end('bye'); return; }
    onData?.(msg);
  });
  conn.on('close', () => end('closed'));
  conn.on('error', () => end('error'));
  return {
    send,
    isOpen: () => opened && !closed,
    close() { send({ t: 'bye' }); setTimeout(() => end('left'), 100); },
    end,
  };
}

// 部屋を作る。コードが使われていたら作り直す(最大5回)
// onDrop: 対戦の前に、入ってきた相手の接続がなくなった(部屋は残る)
export function hostRoom({ ice, onCode, onOpen, onData, onClose, onDrop }) {
  let link = null, peer = null, tries = 0, done = false, ready = false, started = false, closing = false;
  const finish = why => { if (done) return; done = true; onClose?.(why); };
  const fail = why => { if (done) return; try { peer?.destroy(); } catch { /* 無視 */ } finish(why); };
  const api = {
    send: msg => link?.send(msg),
    // やめる: 対戦の前でも部屋(peer)ごと閉じる(つながっている人がいても、部屋コードを残さない)
    close: () => { closing = true; if (link?.isOpen()) link.close(); else fail('left'); },
    // 対戦が始まった。これより前に入ってきた人が抜けても部屋は残す(入り直しや本当の相手を待つ)
    started: () => { started = true; },
    // 版違い・編成エラーを送ったあと: その接続だけ少し後に切り(知らせが届くように)、部屋は残す(読み込み直した相手が入り直せるように)
    reject: (ms = 500) => { const l = link; setTimeout(() => { if (l && link === l && !started) l.end('rejected'); }, ms); },
  };
  const open = () => {
    const code = makeRoomCode();
    const p = new window.Peer(peerIdOf(code), { config: ice });
    peer = p;
    ready = false;
    let announced = false;   // つなぎ直す(reconnect)と 'open' がもう一度来る。同じコードを二度知らせない(申し込みの二重送信を防ぐ)
    p.on('open', () => { if (p !== peer) return; ready = true; if (announced) return; announced = true; onCode?.(code); });
    p.on('connection', conn => {
      if (p !== peer || done || closing) { try { conn.close(); } catch { /* 無視 */ } return; }
      if (link?.isOpen()) { try { conn.close(); } catch { /* 無視 */ } return; }   // 対戦中の2人目は断る
      if (link) link.end('replaced');   // 開きかけの古い接続は捨てて、新しい方を使う
      const mine = wire(conn, p, {
        onOpen, onData, onClose: finish,
        onAbort: () => { if (link === mine) link = null; onDrop?.(); },   // 部屋は残し、入り直しを待つ
        keepRoom: () => !started && !closing,
      });
      link = mine;
    });
    p.on('error', err => {
      if (p !== peer) return;   // 作り直す前の古い部屋
      const type = err?.type || 'error';
      if (type === 'unavailable-id' && !link && ++tries < 5) { peer = null; try { p.destroy(); } catch { /* 無視 */ } open(); return; }
      if (link?.isOpen()) return;   // 対戦中は ping の途切れで判断する
      if (ready && SIGNAL_ERRORS.has(type)) return;   // 待っている間の不調は disconnected でつなぎ直す
      fail(type);
    });
    p.on('disconnected', () => {
      if (p !== peer || done || link?.isOpen()) return;
      try { p.reconnect(); } catch { fail('signal'); }
    });
  };
  open();
  return api;
}

// 部屋に入る。openTimeoutMs たってもつながらなければ connect-timeout で閉じる(中継が無く直接つなげないときに、待ち続けないように)
const OPEN_TIMEOUT_MS = 20000;
export function joinRoom(code, { ice, onOpen, onData, onClose, openTimeoutMs = OPEN_TIMEOUT_MS }) {
  let link = null, done = false;
  const peer = new window.Peer(undefined, { config: ice });
  const finish = why => { if (done) return; done = true; clearTimeout(openTimer); onClose?.(why); };
  const openTimer = setTimeout(() => { if (!link?.isOpen()) fail('connect-timeout'); }, openTimeoutMs);
  const fail = why => { if (done) return; try { peer.destroy(); } catch { /* 無視 */ } finish(why); };
  peer.on('open', () => {
    if (done || link) return;
    const conn = peer.connect(peerIdOf(code), { reliable: true, serialization: 'json' });
    link = wire(conn, peer, { onOpen: () => { clearTimeout(openTimer); onOpen?.(); }, onData, onClose: finish, onAbort: fail });
  });
  peer.on('error', err => {
    if (link?.isOpen()) return;   // 対戦中は ping の途切れで判断する
    fail(err?.type || 'error');
  });
  return {
    send: msg => link?.send(msg),
    close: () => { if (link?.isOpen()) link.close(); else fail('left'); },
  };
}
