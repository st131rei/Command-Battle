import { makeRoomCode, peerIdOf, validMessage } from './protocol.js';

// PeerJS と TURN のアダプタ。index.html で読んだ PeerJS(window.Peer)を使う
const STUN = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const PING_MS = 1000;
const TIMEOUT_MS = 6000;

export async function iceConfig({ app, key } = {}) {
  if (!app || !key) return STUN;
  try {
    const r = await fetch(`https://${encodeURIComponent(app)}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`);
    if (!r.ok) throw new Error(String(r.status));
    const servers = await r.json();
    return Array.isArray(servers) && servers.length ? { iceServers: servers } : STUN;
  } catch {
    return STUN;
  }
}

// 1本のデータ接続を見張る。ping/pong/bye は中で処理し、それ以外の正しいメッセージだけ onData へ
function wire(conn, peer, { onOpen, onData, onClose }) {
  let lastRecv = Date.now(), timer = null, closed = false;
  const end = why => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    try { conn.close(); } catch { /* 無視 */ }
    try { peer.destroy(); } catch { /* 無視 */ }
    onClose?.(why);
  };
  const send = msg => { try { if (conn.open) conn.send(msg); } catch { /* 無視 */ } };
  conn.on('open', () => {
    lastRecv = Date.now();
    timer = setInterval(() => {
      send({ t: 'ping', at: Date.now() });
      if (Date.now() - lastRecv > TIMEOUT_MS) end('timeout');
    }, PING_MS);
    onOpen?.();
  });
  conn.on('data', msg => {
    lastRecv = Date.now();
    if (!validMessage(msg)) return;
    if (msg.t === 'ping') { send({ t: 'pong', at: msg.at }); return; }
    if (msg.t === 'pong') return;
    if (msg.t === 'bye') { end('bye'); return; }
    onData?.(msg);
  });
  conn.on('close', () => end('closed'));
  conn.on('error', () => end('error'));
  return {
    send,
    close() { send({ t: 'bye' }); setTimeout(() => end('left'), 100); },
    end,
  };
}

// 部屋を作る。コードが使われていたら作り直す(最大5回)
export function hostRoom({ ice, onCode, onOpen, onData, onClose }) {
  let link = null, peer = null, tries = 0, done = false;
  const fail = why => { if (done) return; done = true; try { peer?.destroy(); } catch { /* 無視 */ } onClose?.(why); };
  const api = {
    send: msg => link?.send(msg),
    close: () => { if (link) link.close(); else fail('left'); },
  };
  const open = () => {
    const code = makeRoomCode();
    const p = new window.Peer(peerIdOf(code), { config: ice });
    peer = p;
    p.on('open', () => onCode?.(code));
    p.on('connection', conn => {
      if (link) { try { conn.close(); } catch { /* 無視 */ } return; }   // 2人目は断る
      link = wire(conn, p, { onOpen, onData, onClose: why => { if (done) return; done = true; onClose?.(why); } });
    });
    p.on('error', err => {
      if (p !== peer) return;   // 作り直す前の古い部屋
      if (err?.type === 'unavailable-id' && !link && ++tries < 5) { peer = null; try { p.destroy(); } catch { /* 無視 */ } open(); return; }
      if (link) link.end('error'); else fail(err?.type || 'error');
    });
    p.on('disconnected', () => { if (p === peer && !link) fail('signal'); });
  };
  open();
  return api;
}

// 部屋に入る
export function joinRoom(code, { ice, onOpen, onData, onClose }) {
  let link = null, done = false;
  const peer = new window.Peer(undefined, { config: ice });
  const fail = why => { if (done) return; done = true; try { peer.destroy(); } catch { /* 無視 */ } onClose?.(why); };
  peer.on('open', () => {
    const conn = peer.connect(peerIdOf(code), { reliable: true, serialization: 'json' });
    link = wire(conn, peer, { onOpen, onData, onClose: why => { if (done) return; done = true; onClose?.(why); } });
  });
  peer.on('error', err => { if (link && err?.type !== 'peer-unavailable') link.end('error'); else fail(err?.type || 'error'); });
  return {
    send: msg => link?.send(msg),
    close: () => { if (link) link.close(); else fail('left'); },
  };
}
