import { CHARACTERS } from '../data/characters.js';
import { PULL_COST } from './save.js';

// ガチャ: 抽選と重複の処理(DOM に触れない)
export const RATES = { SSR: 0.03, SR: 0.10 };
export const DUP_EXP = { SR: 100, SSR: 300 };
export const MAX_AWAKEN = 5;

const ofRank = rank => Object.values(CHARACTERS).filter(c => c.rank === rank).map(c => c.id);

export function rollOne(rng) {
  const r = rng();
  const rank = r < RATES.SSR ? 'SSR' : r < RATES.SSR + RATES.SR ? 'SR' : null;
  if (!rank) return { kind: 'candy', count: 1 + Math.min(9, Math.floor(rng() * 10)) };
  const ids = ofRank(rank);
  return { kind: 'char', charId: ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))] };
}

export function pull(save, times, rng) {
  if (times !== 1 && times !== 10) return { save, results: null, error: 'times' };
  if (save.stones < times * PULL_COST) return { save, results: null, error: 'stones' };
  const roster = { ...save.roster };
  let candy = save.candy;
  const results = [];
  for (let i = 0; i < times; i++) {
    const r = rollOne(rng);
    if (r.kind === 'candy') { candy += r.count; results.push(r); continue; }
    const own = roster[r.charId];
    if (!own) {
      roster[r.charId] = { awaken: 0, exp: 0, affection: 100 };
      results.push({ kind: 'new', charId: r.charId });
    } else if (own.awaken < MAX_AWAKEN) {
      roster[r.charId] = { ...own, awaken: own.awaken + 1 };
      results.push({ kind: 'awaken', charId: r.charId, awaken: own.awaken + 1 });
    } else {
      const exp = DUP_EXP[CHARACTERS[r.charId].rank];
      roster[r.charId] = { ...own, exp: own.exp + exp };
      results.push({ kind: 'exp', charId: r.charId, exp });
    }
  }
  return { save: { ...save, stones: save.stones - times * PULL_COST, candy, roster }, results };
}
