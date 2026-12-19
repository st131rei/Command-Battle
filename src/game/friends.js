import { activeTeam, onlineFightersOf } from './teams.js';
import { powerOfStats } from './power.js';
import { knownFighter } from './fighter-check.js';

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
// 最終ログイン(2026-12-20 ユーザーの指示)。last = 最後に開いていた時刻。seen は閉じると 0 にするので別に持つ。無ければ ''
export function lastSeenText(last, now) {
  if (!Number.isInteger(last) || last <= 0) return '';
  const min = Math.max(0, Math.floor((now - last) / 60000));
  if (min < 1) return 'たった今';
  if (min < 60) return `${min}分前`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}時間前`;
  return `${Math.floor(min / (24 * 60))}日前`;
}

// 防衛編成 = 「使う編成」(育成込みのステータス。深層解放は入れない)。編成が無ければ null
export function defenseOf(save) {
  const ids = activeTeam(save);
  if (!ids) return null;
  const fighters = onlineFightersOf(save, ids).map(f => ({ charId: f.charId, stats: { ...f.stats }, ...(f.deep ? { deep: { ...f.deep } } : {}), ...(f.costume ? { costume: f.costume } : {}) }));
  return { fighters, power: fighters.reduce((a, f) => a + powerOfStats(f.charId, f.stats, f.deep), 0) };
}
// サーバーから読んだ防衛編成が使えるか(古い版・壊れたデータで止まらないように)
export const validDefense = d => !!d && Array.isArray(d.fighters) && d.fighters.length === 3
  && (d.power === undefined || (typeof d.power === 'number' && Number.isFinite(d.power)))
  && d.fighters.every(f => f && typeof f.charId === 'string' && f.stats && typeof f.stats === 'object' && knownFighter(f));   // 理論値を超えるステータスは knownFighter がはじく

// 結果の一覧 → 自分から見た勝敗。results: [{ mode: 'rt'|'team', winner: uid|'' }]
export function tally(results, me) {
  const z = () => ({ win: 0, lose: 0, draw: 0 });
  const t = { rt: z(), team: z() };
  for (const r of results || []) {
    const m = t[r?.mode];
    if (!m) continue;
    if (!r.winner) m.draw++;
    else if (r.winner === me) m.win++;
    else m.lose++;
  }
  return t;
}
export const recordText = r => `${r.win}勝${r.lose}敗${r.draw ? r.draw + '分' : ''}`;

// 申し込みがまだ有効か
// 未来の時刻(書き換え)は 1分まで(ずっと残る申し込みにならないように)
export const inviteFresh = (inv, now) => !!inv && inv.state === 'wait' && typeof inv.at === 'number' && now - inv.at < INVITE_MS && inv.at - now < INVITE_MS;

// 対戦の勝者(side 'A'|'B'|'draw')→ 記録に書く uid
export const winnerUid = (winner, sides) => (winner === 'A' || winner === 'B' ? sides[winner] : '');
