import { GACHA_TEACHERS } from '../data/managers.js';
import { grantTeacher, ownedTeachers } from './managers.js';
import { CHARACTERS, regularIds } from '../data/characters.js';
import { PULL_COST, newOwned } from './save.js';
import { MAX_AWAKEN } from './awaken.js';
import { eventState } from './event.js';
import { SPECIAL_BANNERS, PICKUP_ORDER } from '../data/banners.js';
import { EVENTS } from '../data/events.js';

// ガチャ: 抽選と重複の処理(DOM に触れない)
export const TEACHER_RATE = 0.01;
export const DUP_CANDY = 50;
const rollCandy = rng => ({ kind: 'candy', count: 1 + Math.min(9, Math.floor(rng() * 10)) });

export function rollTeacher(rng) {
  if (rng() >= TEACHER_RATE) return rollCandy(rng);
  const n = GACHA_TEACHERS.length;
  return { kind: 'teacher', id: GACHA_TEACHERS[Math.min(n - 1, Math.floor(rng() * n))] };
}

export function pullTeacher(save, times, rng) {
  if (times !== 1 && times !== 10) return { save, results: null, error: 'times' };
  if (save.stones < times * PULL_COST) return { save, results: null, error: 'stones' };
  let next = { ...save, stones: save.stones - times * PULL_COST };
  const results = Array.from({ length: times }, () => {
    let result = rollTeacher(rng);
    if (result.kind === 'teacher' && ownedTeachers(next).includes(result.id)) {
      result = { kind: 'candy', count: DUP_CANDY, dup: result.id };
    }
    if (result.kind === 'teacher') next = grantTeacher(next, result.id);
    else next.candy += result.count;
    return result;
  });
  return { save: next, results };
}

export const RATES = { SSR: 0.03, SR: 0.10 };
// 10回引くの 1% は、10枚すべて SSR の「ウルスラパック」(2026-12-23 ユーザーの指示)
export const PACK_RATE = 0.005;   // 2026-12-26 ユーザー指示で 1% から 0.5% に
export { MAX_AWAKEN };

// 恒常の(限定でない)キャラだけ。限定キャラは限定ガチャでだけ出る(2026-12-16)
const ofRank = regularIds;

// ガチャの種類(2026-12-14): 恒常 と ピックアップ(SSR 1人の出る確率を上げる。対象は3日ごとに入れ替わる)
export const PICKUP_SHARE = 0.5;         // SSR が出たとき、ピックアップの SSR になる割合(SSR 3% のうち 1.5%)
export const PICKUP_DAYS = 3;
const EPOCH = Date.UTC(2026, 11, 13, 15);   // 2026-12-14 0:00(日本時間)から数える。どの国の端末でも同じ時刻に切り替わる
const DAY = 24 * 60 * 60 * 1000;
// 決まった表の順(data/banners.js)。恒常の SSR でなくなったものは飛ばす
export const pickupOrder = () => PICKUP_ORDER.filter(id => ofRank('SSR').includes(id));
// 今のガチャの一覧。now はミリ秒。どの端末でも同じ日なら同じピックアップになる
// イベント開催中は、限定ガチャ(限定 SSR・限定 SR の確率アップ)を一番左に出す(2026-12-16)
export function banners(now = Date.now(), events = EVENTS) {
  const e = eventState(now, events);
  const limited = e?.phase === 'open' && e.ev.limited ? [{ id: 'limited', name: '限定ガチャ', pickup: e.ev.limited.ssr, srPickup: e.ev.limited.sr, srShare: e.ev.gacha.srShare,
    main: e.ev.limited.ssr, until: new Date(e.ends - 60 * 1000), ev: e.ev.id }] : [];
  const special = SPECIAL_BANNERS
    .filter(b => b.start <= now && now < b.end)
    .map(b => ({ ...b, main: b.pickup, until: new Date(b.end - 60 * 1000) }));
  return [...limited, ...special, ...regularBanners(now), { id: 'teacher', name: '教師ガチャ' }];
}
function regularBanners(now) {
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
// opts.srPickup・srShare: SR が出たとき srShare の割合でこの SR(限定ガチャ)。限定キャラは恒常の一覧に無いので、外れたら恒常から
// opts.ssrRate: このガチャの SSR の確率(無ければ RATES.SSR。まつむらピックアップは 2%。2026-12-25)
export function rollOne(rng, { pickup = null, sure = false, srPickup = null, srShare = 0, ssr = false, ssrRate = RATES.SSR } = {}) {
  const r = rng();
  const rank = ssr ? 'SSR' : sure ? (r < ssrRate ? 'SSR' : 'SR') : r < ssrRate ? 'SSR' : r < ssrRate + RATES.SR ? 'SR' : null;
  if (!rank) return rollCandy(rng);
  let ids = ofRank(rank);
  const ok = id => !!id && Object.hasOwn(CHARACTERS, id) && !CHARACTERS[id].hidden;   // 知らない・隠しのキャラは出さない
  if (rank === 'SSR' && ok(pickup) && CHARACTERS[pickup].rank === 'SSR') {
    if (rng() < PICKUP_SHARE) return { kind: 'char', charId: pickup };
    ids = ids.filter(id => id !== pickup);
  }
  if (rank === 'SR' && ok(srPickup) && CHARACTERS[srPickup].rank === 'SR') {
    if (rng() < srShare) return { kind: 'char', charId: srPickup };
  }
  return { kind: 'char', charId: ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))] };
}

// 提供割合(%)。normal は1回引く、ten は10回引くの1〜9回目、tenth は10回引くの10回目
// 10回引くは PACK_RATE でウルスラパック(すべて SSR)になるので、その分を混ぜた割合にする(2026-12-23)
export function rateTable(pickup = null, srPickup = null, srShare = 0, ssrRate = RATES.SSR) {
  const table = sure => {
    // 限定のピックアップは恒常の一覧に無いので先頭に足す
    const ssr = pickup && !ofRank('SSR').includes(pickup) ? [pickup, ...ofRank('SSR')] : ofRank('SSR');
    const sr = srPickup ? [srPickup, ...ofRank('SR')] : ofRank('SR');
    const pSSR = ssrRate, pSR = sure ? 1 - ssrRate : RATES.SR;
    const ssrOf = id => (pickup ? (id === pickup ? pSSR * PICKUP_SHARE : pSSR * (1 - PICKUP_SHARE) / (ssr.length - 1)) : pSSR / ssr.length);
    const srRate = id => (srPickup ? (id === srPickup ? pSR * srShare : pSR * (1 - srShare) / (sr.length - 1)) : pSR / sr.length);
    return {
      SSR: pSSR * 100, SR: pSR * 100, candy: sure ? 0 : (1 - pSSR - pSR) * 100,
      chars: [...ssr.map(id => ({ id, rate: ssrOf(id) * 100 })), ...sr.map(id => ({ id, rate: srRate(id) * 100 }))],
    };
  };
  // ウルスラパックの分を混ぜる: SSR のキャラは SSR の中の割合で PACK_RATE ぶん上がる
  const withPack = x => {
    const ssrShare = id => x.chars.find(c => c.id === id).rate / x.SSR;
    return {
      SSR: PACK_RATE * 100 + (1 - PACK_RATE) * x.SSR, SR: (1 - PACK_RATE) * x.SR, candy: (1 - PACK_RATE) * x.candy,
      chars: x.chars.map(c => ({ id: c.id, rate: (1 - PACK_RATE) * c.rate + (CHARACTERS[c.id].rank === 'SSR' ? PACK_RATE * 100 * ssrShare(c.id) : 0) })),
    };
  };
  const normal = table(false);
  return { normal, ten: withPack(normal), tenth: withPack(table(true)) };
}

export function pull(save, times, rng, { pickup = null, srPickup = null, srShare = 0, ssrRate = RATES.SSR } = {}) {
  if (times !== 1 && times !== 10) return { save, results: null, error: 'times' };
  if (save.stones < times * PULL_COST) return { save, results: null, error: 'stones' };
  const roster = { ...save.roster };
  const awakenStones = { ...(save.awakenStones || {}) };
  let candy = save.candy;
  const results = [];
  const pack = times === 10 && rng() < PACK_RATE;   // ウルスラパック: 10枚すべて SSR(ピックアップの割合はふだんどおり)
  for (let i = 0; i < times; i++) {
    const r = rollOne(rng, { pickup, srPickup, srShare, ssrRate, sure: times === 10 && i === 9, ssr: pack });   // 10回引くの10回目は SR 以上確定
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
  return { save: { ...save, stones: save.stones - times * PULL_COST, candy, roster, awakenStones }, results, ...(pack ? { pack: true } : {}) };
}
