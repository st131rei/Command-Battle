import { CHARACTERS } from '../data/characters.js';

// ガチャの結果をめくる演出の段取り(DOM に触れない。2026-12-23)
// 確定演出は SSR が出ているときだけ出る。咆哮は OMEN_RATE、金の裏面は GOLD_RATE(2026-12-23 ユーザーの指示で 50%)
export const OMEN_RATE = 0.3;
export const GOLD_RATE = 0.5;

const tierOf = r => (r.kind === 'candy' ? 'candy' : CHARACTERS[r.charId]?.rank === 'SSR' ? 'SSR' : 'SR');

export function revealPlan(results, rng) {
  const tiers = results.map(tierOf);
  const hasSSR = tiers.includes('SSR');
  const roar = hasSSR && rng() < OMEN_RATE;
  const gold = hasSSR && rng() < GOLD_RATE;
  return { roar, cards: tiers.map(tier => ({ tier, gold: gold && tier === 'SSR' })) };
}
