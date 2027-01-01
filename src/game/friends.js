// フレンドと PvP の、サーバーに依存しない部分(2026-12-14)。DOM・Firebase に触れない
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 見間違えやすい I・O・0・1 を除く
const CODE_LEN = 8;
export const NAME_MAX = 12;
export const ONLINE_MS = 90 * 1000;    // 最後に開いてからこれ以内ならオンライン
export const HEARTBEAT_MS = 45 * 1000;
export const LIST_REFRESH_MS = 30 * 1000;   // フレンド画面を開いている間、一覧を読み直す間隔
export const INVITE_MS = 60 * 1000;    // 申し込みの有効時間

export const makeFriendCode = rng => Array.from({ length: CODE_LEN }, () => CODE_CHARS[Math.floor(rng() * CODE_CHARS.length)]).join('');
// 入力を正規化。小文字・ハイフン・空白を許す。正しくなければ ''
export function normalizeFriendCode(s) {
  const c = String(s ?? '').toUpperCase().replace(/[\s-]/g, '');
  return c.length === CODE_LEN && [...c].every(ch => CODE_CHARS.includes(ch)) ? c : '';
}
export const formatCode = c => `${c.slice(0, 4)}-${c.slice(4)}`;
export const cleanName = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
export const pairId = (a, b) => [a, b].sort().join('_');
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
// 受けた側で消してよい古い申し込み。at は送った人の端末の時計なので、時計がずれていても届いた申し込みを消さないように、表示より大きく余裕をとる
export const INVITE_DROP_MS = 10 * 60 * 1000;
export const inviteStale = (inv, now) => typeof inv?.at !== 'number' || now - inv.at > INVITE_DROP_MS;

// 対戦の勝者(side 'A'|'B'|'draw')→ 記録に書く uid
export const winnerUid = (winner, sides) => (winner === 'A' || winner === 'B' ? sides[winner] : '');
