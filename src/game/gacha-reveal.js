import { CHARACTERS } from '../data/characters.js';

// ガチャの結果をめくる演出の段取り(DOM に触れない。2026-12-23)
// 確定演出(咆哮・金の裏面)は SSR が出ているときだけ、それぞれ OMEN_RATE の確率で出る
export const OMEN_RATE = 0.3;

const tierOf = r => (r.kind === 'candy' ? 'candy' : CHARACTERS[r.charId]?.rank === 'SSR' ? 'SSR' : 'SR');

export function revealPlan(results, rng) {
  const tiers = results.map(tierOf);
  const hasSSR = tiers.includes('SSR');
  const roar = hasSSR && rng() < OMEN_RATE;
  const gold = hasSSR && rng() < OMEN_RATE;
  return { roar, cards: tiers.map(tier => ({ tier, gold: gold && tier === 'SSR' })) };
}
