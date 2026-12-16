import { CHARACTERS } from '../data/characters.js';
import { PULL_COST, newOwned } from './save.js';
import { MAX_AWAKEN } from './awaken.js';

// ガチャ: 抽選と重複の処理(DOM に触れない)
export const RATES = { SSR: 0.03, SR: 0.10 };
export { MAX_AWAKEN };

// 恒常の(限定でない)キャラだけ。限定キャラは限定ガチャでだけ出る(2026-12-16)
const ofRank = rank => Object.values(CHARACTERS).filter(c => c.rank === rank && !c.hidden && !c.limited).map(c => c.id);

// ガチャの種類(2026-12-14): 恒常 と ピックアップ(SSR 1人の出る確率を上げる。対象は3日ごとに入れ替わる)
export const PICKUP_SHARE = 0.5;         // SSR が出たとき、ピックアップの SSR になる割合(SSR 3% のうち 1.5%)
export const PICKUP_DAYS = 3;
const EPOCH = Date.UTC(2026, 11, 13, 15);   // 2026-12-14 0:00(日本時間)から数える。どの国の端末でも同じ時刻に切り替わる
const DAY = 24 * 60 * 60 * 1000;
export const pickupOrder = () => ofRank('SSR');
// 今のガチャの一覧。now はミリ秒。どの端末でも同じ日なら同じピックアップになる
export function banners(now = Date.now()) {
  const order = pickupOrder(), k = Math.floor((now - EPOCH) / (PICKUP_DAYS * DAY));
  const idx = ((k % order.length) + order.length) % order.length;
  const until = new Date(EPOCH + (k + 1) * PICKUP_DAYS * DAY - 60 * 1000);
  const day = Math.floor((now - EPOCH) / DAY);
  return [
    { id: 'pickup', name: 'ピックアップガチャ', pickup: order[idx], main: order[idx], until },
    { id: 'standard', name: '恒常ガチャ', pickup: null, main: order[(((day + 4) % order.length) + order.length) % order.length], until: null },
  ];
}

// 1回分。opts.pickup: ピックアップの SSR / opts.sure: SR 以上確定(10回引くの10回目)
export function rollOne(rng, { pickup = null, sure = false } = {}) {
  const r = rng();
  const rank = sure ? (r < RATES.SSR ? 'SSR' : 'SR') : r < RATES.SSR ? 'SSR' : r < RATES.SSR + RATES.SR ? 'SR' : null;
  if (!rank) return { kind: 'candy', count: 1 + Math.min(9, Math.floor(rng() * 10)) };
  let ids = ofRank(rank);
  if (rank === 'SSR' && pickup && ids.includes(pickup)) {
    if (rng() < PICKUP_SHARE) return { kind: 'char', charId: pickup };
    ids = ids.filter(id => id !== pickup);
  }
  return { kind: 'char', charId: ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))] };
}

// 提供割合(%)。normal は1回引く・10回引くの1〜9回目、tenth は10回引くの10回目
export function rateTable(pickup = null) {
  const table = sure => {
    const ssr = ofRank('SSR'), sr = ofRank('SR');
    const pSSR = RATES.SSR, pSR = sure ? 1 - RATES.SSR : RATES.SR;
    const ssrRate = id => (pickup && ssr.includes(pickup) ? (id === pickup ? pSSR * PICKUP_SHARE : pSSR * (1 - PICKUP_SHARE) / (ssr.length - 1)) : pSSR / ssr.length);
    return {
      SSR: pSSR * 100, SR: pSR * 100, candy: sure ? 0 : (1 - pSSR - pSR) * 100,
      chars: [...ssr.map(id => ({ id, rate: ssrRate(id) * 100 })), ...sr.map(id => ({ id, rate: pSR / sr.length * 100 }))],
    };
  };
  return { normal: table(false), tenth: table(true) };
}

export function pull(save, times, rng, { pickup = null } = {}) {
  if (times !== 1 && times !== 10) return { save, results: null, error: 'times' };
  if (save.stones < times * PULL_COST) return { save, results: null, error: 'stones' };
  const roster = { ...save.roster };
  const awakenStones = { ...(save.awakenStones || {}) };
  let candy = save.candy;
  const results = [];
  for (let i = 0; i < times; i++) {
    const r = rollOne(rng, { pickup, sure: times === 10 && i === 9 });   // 10回引くの10回目は SR 以上確定
    if (r.kind === 'candy') { candy += r.count; results.push(r); continue; }
    const own = roster[r.charId];
    if (!own) {
      roster[r.charId] = newOwned();
      results.push({ kind: 'new', charId: r.charId });
    } else {
      // ダブり: そのキャラの覚醒石が1個(覚醒は自分で行う。2026-12-14)
      awakenStones[r.charId] = (awakenStones[r.charId] || 0) + 1;
      results.push({ kind: 'stone', charId: r.charId });
    }
  }
  return { save: { ...save, stones: save.stones - times * PULL_COST, candy, roster, awakenStones }, results };
}
