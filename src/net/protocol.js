// 通信の決めごと: メッセージの形・部屋コード・招待リンク(PeerJS には触れない)
import { isObj, isNum } from '../data/is.js';
import { makeCode, readCode } from '../game/codes.js';
export const PROTOCOL = 17;   // 2: 継続ダメージ・MP回復・特性2 / 3: 回復無効化・身代わり・相乗効果・勝敗の報酬 / 4: 降参(2026-12-13) / 5: サドンデス・20ターンの判定(2026-12-13) / 6: 連携ボーナス(友情技の廃止)・スモールの2回目の先制(2026-12-15) / 7: 継続ダメージまわりの調整・触媒・死ぬ気でかばう・予習済み・乗り換え上手(2026-12-16) / 8: 限定キャラ(2026-12-16) / 9: 限定やまぐち(スピードスター・守備職人・ファインプレー)(2026-12-31) / 10: 防御・集中・会心の見直し(2027-01-01) / 11: フレンド対戦の深層解放(2027-01-01) / 12: 大会モード(hello の tour)(2027-01-02) / 13: かずま〈バースデードクター〉(被ダメ軽減・回診)・発勁の見直し(2027-01-03) / 14: 毒・電気の強化(2027-01-02) / 15: 監督(2027-01-02) / 16: おくやまの調整(2027-01-02) / 17: 担任は必ず付く・大会のチームの縛りなし(2027-01-03)
export { CODE_CHARS } from '../game/codes.js';

// 部屋コードは4文字。読むときは空白だけ取る
export const makeRoomCode = (rng = Math.random) => makeCode(4, rng);
export const normalizeCode = s => (typeof s === 'string' ? readCode(s, 4) : null);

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
    case 'hello': return isNum(m.v) && (m.manager === undefined || typeof m.manager === 'string') && Array.isArray(m.team) && m.team.length === 3 && m.team.every(isFighter) && (m.tour === undefined || isTour(m.tour));
    case 'start': return isObj(m.state);
    case 'result': return isNum(m.turn) && isObj(m.result) && isObj(m.result.state) && Array.isArray(m.result.events);
    case 'cmd': case 'draft': return isNum(m.turn) && isObj(m.commands);
    case 'ready': return isNum(m.turn);
    case 'timer': return isNum(m.turn) && isNum(m.ms);
    case 'ping': case 'pong': return isNum(m.at);
    case 'bye': case 'wait': return true;
    case 'surrender': return m.loser === undefined || m.loser === 'A' || m.loser === 'B';
    case 'error': return typeof m.reason === 'string';
    default: return false;
  }
}
