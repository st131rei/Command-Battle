import { CHARACTERS } from '../data/characters.js';

// プロフィールとプレイヤーランク(2026-12-14 ユーザーの指示)
// ランク: バトルの経験値で上がる。だんだん上がりにくい。最大 50。上がるたびに石 100
export const RANK = {
  max: 50,
  need: r => 40 + 20 * (r - 1),            // ランク r → r+1 に必要な経験値(1→2 が 40、49→50 が 1000)
  exp: { win: 30, lose: 10, draw: 15 },     // 1戦の経験値。降参の負けは 0
  stones: 100,
};
export const COMMENT_MAX = 20;
export const PROFILE_NAME_MAX = 12;
export const MODES = ['cpu', 'online', 'friendRt', 'friendTeam'];
export const MODE_LABEL = { cpu: 'CPU戦', online: 'オンライン対戦', friendRt: 'フレンド(リアルタイム)', friendTeam: 'フレンド(編成戦)' };

export function rankOf(exp) {
  let rank = 1, rest = Math.max(0, exp | 0);
  while (rank < RANK.max && rest >= RANK.need(rank)) { rest -= RANK.need(rank); rank++; }
  return rank >= RANK.max ? { rank: RANK.max, into: 0, need: 0 } : { rank, into: rest, need: RANK.need(rank) };
}

const intIn = (v, def = 0) => (Number.isInteger(v) && v >= 0 ? v : def);
const rec = r => ({ win: intIn(r?.win), lose: intIn(r?.lose), draw: intIn(r?.draw) });
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

// セーブに足す項目を整える(古いセーブはランク1・記録なしから)
export function normalizeProfile(raw) {
  const p = isObj(raw.profile) ? raw.profile : {};
  const icon = typeof p.icon === 'string' && Object.hasOwn(CHARACTERS, p.icon) && !CHARACTERS[p.icon].hidden ? p.icon : '';
  const r = isObj(raw.records) ? raw.records : {};
  return {
    profile: { name: str(p.name, PROFILE_NAME_MAX), icon, comment: str(p.comment, COMMENT_MAX) },
    playerExp: intIn(raw.playerExp),
    records: Object.fromEntries(MODES.map(m => [m, rec(r[m])])),
  };
}

// 1戦の結果を記録する。result: 'win'|'lose'|'draw'。surrendered: 降参(経験値なし)
// 戻り値 { save, gained, ups(上がったランクの数), stones, rank }
export function recordBattle(save, mode, result, { surrendered = false } = {}) {
  if (!MODES.includes(mode) || !['win', 'lose', 'draw'].includes(result)) return { save, gained: 0, ups: 0, stones: 0, rank: rankOf(save.playerExp || 0).rank };
  const key = { win: 'win', lose: 'lose', draw: 'draw' }[result];
  const records = { ...save.records, [mode]: { ...rec(save.records?.[mode]), [key]: rec(save.records?.[mode])[key] + 1 } };
  const before = rankOf(save.playerExp || 0).rank;
  const gained = surrendered ? 0 : RANK.exp[result];
  const playerExp = (save.playerExp || 0) + gained;
  const rank = rankOf(playerExp).rank, ups = rank - before, stones = ups * RANK.stones;
  return { save: { ...save, records, playerExp, stones: save.stones + stones }, gained, ups, stones, rank };
}

export const resultOf = (winner, mySide) => (winner === mySide ? 'win' : winner === 'draw' || !winner ? 'draw' : 'lose');
export function winRate(r) {
  const n = r.win + r.lose + r.draw;
  return n ? `${Math.round((r.win / n) * 1000) / 10}%` : '—';
}
// 結果画面に足す1行
export const rankText = r => [r.gained ? `ランク経験値 +${r.gained}` : '', r.ups ? `プレイヤーランク ${r.rank} に上がった！ 星片 +${r.stones}` : ''].filter(Boolean).join('・');
