import { CHARACTERS } from '../data/characters.js';
import { DEEP, RANKS } from '../data/deep.js';

// 深層解放の計算(DOM に触れない)。2026-12-15
// own.deep: 長さ 10 の配列。null = 未解放、{ rank, stat } = 普通のマス、{ rank, kind } = 特別なマス
const KINDS = Object.keys(DEEP.kinds);
const ZERO = () => Object.fromEntries(KINDS.map(k => [k, 0]));
export const DEEP_MAX_PCT = (DEEP.slots - DEEP.special.length) * DEEP.statPct.SSR;
export const isSpecial = slot => DEEP.special.includes(slot);
const costOf = slot => DEEP.cost[isSpecial(slot) ? 'special' : 'normal'];
export const unlockCost = slot => costOf(slot).unlock;
export const rerollCost = slot => costOf(slot).reroll;

// keepUnknown: 普通のマスの知らないステータス(新しい版のマス)も形だけ確かめて残す(セーブ用。2026-12-27)
function cleanTile(t, slot, keepUnknown = false) {
  if (!t || typeof t !== 'object' || !RANKS.includes(t.rank)) return null;
  if (isSpecial(slot)) return KINDS.includes(t.kind) ? { rank: t.rank, kind: t.kind } : null;
  return DEEP.STATS.includes(t.stat) || (keepUnknown && typeof t.stat === 'string' && t.stat) ? { rank: t.rank, stat: t.stat } : null;
}
const tilesOf = (own, keepUnknown) => {
  const raw = Array.isArray(own?.deep) ? own.deep : [];
  return Array.from({ length: DEEP.slots }, (_, i) => cleanTile(raw[i], i, keepUnknown));
};
// 計算・画面用: 知らないマスは未解放と同じ(効果なし)
export const deepOf = own => tilesOf(own, false);
// セーブ用: 解放済みが1つも無ければ undefined(項目を作らない)。新しい版のマスは消さない
export const normalizeDeep = d => { const t = tilesOf({ deep: d }, true); return t.some(Boolean) ? t : undefined; };
// 古い版の普通のマス({ rank } だけ。2026-12-18 にステータスを足す前の形)
export const isOldTile = (t, slot) => !isSpecial(slot) && RANKS.includes(t?.rank) && !('stat' in t);

// 乱数はレアリティ → 種類の順
export function rollTile(rng, slot) {
  const r = rng();
  const rank = r < DEEP.rates.R ? 'R' : r < DEEP.rates.R + DEEP.rates.SR ? 'SR' : 'SSR';
  const special = isSpecial(slot);
  const choices = special ? KINDS : DEEP.STATS;
  const value = choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))];
  return special ? { rank, kind: value } : { rank, stat: value };
}

export function deepStatPcts(own) {
  const totals = Object.fromEntries(DEEP.STATS.map(k => [k, 0]));
  for (const t of deepOf(own)) {
    if (t?.stat) totals[t.stat] += DEEP.statPct[t.rank];
  }
  return totals;
}
export function deepEffects(own) {
  const e = ZERO();
  deepOf(own).forEach((t, i) => { if (t && isSpecial(i)) e[t.kind] += DEEP.kinds[t.kind][t.rank]; });
  return e;
}

const okSlot = slot => Number.isInteger(slot) && slot >= 0 && slot < DEEP.slots;
const owned = (save, id) => !!save.roster?.[id] && Object.hasOwn(CHARACTERS, id);
const setTile = (save, id, slot, tile) => {
  const deep = tilesOf(save.roster[id], true);   // ほかのマスの新しい版の効果も残す
  deep[slot] = tile;
  return { ...save, roster: { ...save.roster, [id]: { ...save.roster[id], deep } } };
};

// 解放する: 深層の雫を使う。未解放・雫が足りるときだけ(そうでなければ同じ save)
export function unlockTile(save, id, slot, rng) {
  if (!okSlot(slot) || !owned(save, id) || tilesOf(save.roster[id], true)[slot]) return save;
  const cost = unlockCost(slot), drops = save.drops || 0;
  if (drops < cost) return save;
  return { ...setTile(save, id, slot, rollTile(rng, slot)), drops: drops - cost };
}
// 引き直す: 飴を使って、そのマスの効果を置き換える
export function rerollTile(save, id, slot, rng) {
  if (!okSlot(slot) || !owned(save, id) || !deepOf(save.roster[id])[slot]) return save;
  const cost = rerollCost(slot);
  if ((save.candy || 0) < cost) return save;
  return { ...setTile(save, id, slot, rollTile(rng, slot)), candy: save.candy - cost };
}
// まとめて引くの止まる条件: レアリティと種類が両方一致。普通のマスは種類の指定を省略できる
function matches(tile, slot, { ranks, kinds, stats = [] }) {
  if (!tile || !ranks.includes(tile.rank)) return false;
  return isSpecial(slot) ? kinds.includes(tile.kind) : !stats.length || stats.includes(tile.stat);
}
// まとめて引く: 条件に合ったら止まる。飴が尽きる・max 回で止まる。{ save, tries, hit }
export function rerollUntil(save, id, slot, rng, cond) {
  let s = save, tries = 0;
  const max = Number.isInteger(cond.max) ? cond.max : 0;
  while (tries < max) {
    const next = rerollTile(s, id, slot, rng);
    if (next === s) break;
    s = next; tries++;
    if (matches(deepOf(s.roster[id])[slot], slot, cond)) return { save: s, tries, hit: true };
  }
  return { save: s, tries, hit: false };
}
// 飴で引ける回数
export const rerollsAffordable = (save, slot) => Math.floor((save.candy || 0) / rerollCost(slot));
