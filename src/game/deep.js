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

function cleanTile(t, slot) {
  if (!t || typeof t !== 'object' || !RANKS.includes(t.rank)) return null;
  if (!isSpecial(slot)) return DEEP.STATS.includes(t.stat) ? { rank: t.rank, stat: t.stat } : null;
  return KINDS.includes(t.kind) ? { rank: t.rank, kind: t.kind } : null;
}
export function deepOf(own) {
  const raw = Array.isArray(own?.deep) ? own.deep : [];
  return Array.from({ length: DEEP.slots }, (_, i) => cleanTile(raw[i], i));
}
// セーブ用: 解放済みが1つも無ければ undefined(項目を作らない)
export const normalizeDeep = d => { const t = deepOf({ deep: d }); return t.some(Boolean) ? t : undefined; };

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
  const deep = deepOf(save.roster[id]);
  deep[slot] = tile;
  return { ...save, roster: { ...save.roster, [id]: { ...save.roster[id], deep } } };
};

// 解放する: 深層の雫を使う。未解放・雫が足りるときだけ(そうでなければ同じ save)
export function unlockTile(save, id, slot, rng) {
  if (!okSlot(slot) || !owned(save, id) || deepOf(save.roster[id])[slot]) return save;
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
// まとめて引く: レアリティと種類が両方一致したら止まる。普通のマスは種類の指定を省略できる。
// 飴が尽きる・max 回で止まる。{ save, tries, hit }
export function matches(tile, slot, { ranks, kinds, stats = [] }) {
  if (!tile || !ranks.includes(tile.rank)) return false;
  return isSpecial(slot) ? kinds.includes(tile.kind) : !stats.length || stats.includes(tile.stat);
}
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
