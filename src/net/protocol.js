// 通信の決めごと: メッセージの形・部屋コード・招待リンク(PeerJS には触れない)
import { isObj, isNum } from '../data/is.js';
export const PROTOCOL = 12;   // 2: 継続ダメージ・MP回復・特性2 / 3: 回復無効化・身代わり・相乗効果・勝敗の報酬 / 4: 降参(2026-12-13) / 5: サドンデス・20ターンの判定(2026-12-13) / 6: 連携ボーナス(友情技の廃止)・スモールの2回目の先制(2026-12-15) / 7: 継続ダメージまわりの調整・触媒・死ぬ気でかばう・予習済み・乗り換え上手(2026-12-16) / 8: 限定キャラ(2026-12-16) / 9: 限定やまぐち(スピードスター・守備職人・ファインプレー)(2026-12-31) / 10: 防御・集中・会心の見直し(2027-01-01) / 11: フレンド対戦の深層解放(2027-01-01) / 12: 大会モード(hello の tour)(2027-01-02)
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode(rng = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.min(CODE_CHARS.length - 1, Math.floor(rng() * CODE_CHARS.length))];
  return s;
}

export function normalizeCode(s) {
  if (typeof s !== 'string') return null;
  const c = s.replace(/\s+/g, '').toUpperCase();
  return c.length === 4 && [...c].every(ch => CODE_CHARS.includes(ch)) ? c : null;
}

export const peerIdOf = code => 'command-battle-' + code;

export function inviteUrl(base, { room, app, key }) {
  const p = new URLSearchParams({ room });
  if (app) p.set('app', app);
  if (key) p.set('key', key);
  return base.split('#')[0] + '#' + p.toString();
}

export function parseInvite(hash) {
  const p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  return { room: normalizeCode(p.get('room')), app: p.get('app') || '', key: p.get('key') || '' };
}

const isFighter = f => isObj(f) && typeof f.charId === 'string' && isObj(f.stats);
// 大会の試合の hello に付ける { code, mid, ids: 選んだ3体の id }(2027-01-02)
const isTour = t => isObj(t) && typeof t.code === 'string' && typeof t.mid === 'string'
  && Array.isArray(t.ids) && t.ids.length === 3 && t.ids.every(id => typeof id === 'string');

export function validMessage(m) {
  if (!isObj(m) || typeof m.t !== 'string') return false;
  switch (m.t) {
    case 'hello': return isNum(m.v) && Array.isArray(m.team) && m.team.length === 3 && m.team.every(isFighter) && (m.tour === undefined || isTour(m.tour));
    case 'start': return isObj(m.state);
    case 'result': return isNum(m.turn) && isObj(m.result) && isObj(m.result.state) && Array.isArray(m.result.events);
    case 'cmd': case 'draft': return isNum(m.turn) && isObj(m.commands);
    case 'ready': return isNum(m.turn);
    case 'timer': return isNum(m.turn) && isNum(m.ms);
    case 'ping': case 'pong': return isNum(m.at);
    case 'bye': return true;
    case 'surrender': return m.loser === undefined || m.loser === 'A' || m.loser === 'B';
    case 'error': return typeof m.reason === 'string';
    default: return false;
  }
}
