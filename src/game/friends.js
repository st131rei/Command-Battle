// フレンドと PvP の、サーバーに依存しない部分(2026-12-14)。DOM・Firebase に触れない
import { makeCode, readCode } from './codes.js';
import { PROFILE_NAME_MAX, cleanText } from './profile.js';
export { CODE_CHARS } from './codes.js';
const CODE_LEN = 8;
export const NAME_MAX = PROFILE_NAME_MAX;
export const ONLINE_MS = 90 * 1000;    // 最後に開いてからこれ以内ならオンライン
export const HEARTBEAT_MS = 45 * 1000;
export const LIST_REFRESH_MS = 30 * 1000;   // フレンド画面を開いている間、一覧を読み直す間隔
export const INVITE_MS = 60 * 1000;    // 申し込みの有効時間

export const makeFriendCode = rng => makeCode(CODE_LEN, rng);
// 入力を正規化。小文字・ハイフン・空白を許す。正しくなければ ''
export const normalizeFriendCode = s => readCode(String(s ?? ''), CODE_LEN, { hyphen: true }) || '';
export const formatCode = c => `${c.slice(0, 4)}-${c.slice(4)}`;
export const cleanName = s => cleanText(s, NAME_MAX);
export const pairId = (a, b) => [a, b].sort().join('_');
// サーバーの時刻(Firestore の Timestamp)を数(ミリ秒)に直す。前に端末の時計で書いた数もそのまま読む。どちらでもなければ 0
// 2027-01-02 レビュー: 端末の時計がずれていてもルールで断られないように、at・seen・last はサーバーの時刻で書く
export const toMs = t => (typeof t === 'number' && Number.isFinite(t) ? t : typeof t?.toMillis === 'function' ? Math.floor(t.toMillis()) : 0);
export const isOnline = (seen, now) => typeof seen === 'number' && now - seen < ONLINE_MS;
export const lastActive = f => Math.max(f.last || 0, f.seen || 0);
export const friendOrder = (a, b) => (!!a.pending - !!b.pending)
  || (b.seen || 0) - (a.seen || 0) || lastActive(b) - lastActive(a);

// 最終ログイン(2026-12-20 ユーザーの指示)。last = 最後に開いていた時刻。seen は閉じると 0 にするので別に持つ。無ければ ''
export function lastSeenText(last, now) {
  if (!Number.isInteger(last) || last <= 0) return '';
  const min = Math.max(0, Math.floor((now - last) / 60000));
  if (min < 1) return 'たった今';
  if (min < 60) return `${min}分前`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}時間前`;
  return `${Math.floor(min / (24 * 60))}日前`;
}

// 申し込みがまだ有効か
// 未来の時刻(書き換え)は 1分まで(ずっと残る申し込みにならないように)
export function inviteNotice(name, inv) {
  const deep = inv.deep === true;
  return { deep, text: name + 'さんから対戦の申し込み' + (deep ? '(深層解放あり)' : '') };
}

export const inviteFresh = (inv, now) => !!inv && inv.state === 'wait' && typeof inv.at === 'number' && now - inv.at < INVITE_MS && inv.at - now < INVITE_MS;
// 受けた側で消してよい古い申し込み。at はサーバーの時刻で、比べるのは受けた人の端末の時計なので、時計がずれていても届いた申し込みを消さないように、表示より大きく余裕をとる
export const INVITE_DROP_MS = 10 * 60 * 1000;
export const inviteStale = (inv, now) => typeof inv?.at !== 'number' || now - inv.at > INVITE_DROP_MS;

// 対戦の勝者(side 'A'|'B'|'draw')→ 記録に書く uid
export const winnerUid = (winner, sides) => (winner === 'A' || winner === 'B' ? sides[winner] : '');
