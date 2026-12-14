import { CHARACTERS } from '../data/characters.js';

// 覚醒(2026-12-14 ユーザーの指示で手動に): キャラがダブるとそのキャラの「覚醒石」が1個。
// 覚醒石で覚醒する(段階ごとに必要数が増える)か、砕いて「聖晶」にする。聖晶はキャラを選んで覚醒石と交換できる
export const MAX_AWAKEN = 5;
export const AWAKEN_COST = [1, 1, 2, 2, 3];          // 覚醒0→1 … 4→5 に使う石の数(合計9)
export const SHARD_PER_STONE = { SR: 5, SSR: 20 };   // 覚醒石1個を砕いたときの聖晶
export const SHARD_PRICE = { SR: 50, SSR: 200 };     // 覚醒石1個と交換するのに使う聖晶

export const stonesOf = (save, id) => save.awakenStones?.[id] || 0;
export const awakenCost = own => (own.awaken < MAX_AWAKEN ? AWAKEN_COST[own.awaken] : null);
// 覚醒 a までに使った石の合計(覚醒済みのキャラを石に戻すとき)
export const stonesSpent = a => AWAKEN_COST.slice(0, Math.max(0, Math.min(MAX_AWAKEN, a))).reduce((x, y) => x + y, 0);

const withStones = (save, id, n) => ({ ...save, awakenStones: { ...(save.awakenStones || {}), [id]: n } });

// 覚醒する。できなければ同じ save を返す
export function awaken(save, id) {
  const own = save.roster[id];
  if (!own) return save;
  const cost = awakenCost(own);
  if (cost == null || stonesOf(save, id) < cost) return save;
  const next = withStones(save, id, stonesOf(save, id) - cost);
  return { ...next, roster: { ...save.roster, [id]: { ...own, awaken: own.awaken + 1 } } };
}

// 覚醒石を n 個砕いて聖晶にする
export function crush(save, id, n = 1) {
  const c = CHARACTERS[id];
  if (!c || !Number.isInteger(n) || n < 1 || stonesOf(save, id) < n) return save;
  return { ...withStones(save, id, stonesOf(save, id) - n), shards: (save.shards || 0) + n * SHARD_PER_STONE[c.rank] };
}

// 聖晶で、持っているキャラの覚醒石1個と交換する(恒常キャラ = 仮キャラ以外)
export function exchange(save, id) {
  const c = CHARACTERS[id];
  if (!c || c.hidden || !save.roster[id]) return save;
  const price = SHARD_PRICE[c.rank];
  if ((save.shards || 0) < price) return save;
  return { ...withStones(save, id, stonesOf(save, id) + 1), shards: save.shards - price };
}
