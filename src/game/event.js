import { EVENTS, DAY } from '../data/events.js';
import { CHARACTERS } from '../data/characters.js';
import { addStone, grantCharacter } from './save.js';
import { grantCosmetic } from './shop.js';
import { isObj, natFloor as nat } from '../data/is.js';   // 数は小数を切り捨てる(0 にしない)

// イベント(2026-12-16): 期間・強敵・メダル・ミッション・交換所の計算(DOM に触れない。now はミリ秒を引数で受ける)
// save.events = { [evId]: { medals, boss: { lv, hp|null }, attempts, damage, kills, withLimited, gachaPulls, claimed, bought, firstKills } }

export const eventOf = id => EVENTS.find(e => e.id === id) || null;

// その時刻のイベントの段階: open(開催中)・shop(交換所だけ)・null(どちらでもない)
function phaseOf(ev, now) {
  if (!ev || !Number.isFinite(ev.start)) return null;
  const end = ev.start + ev.days * DAY, shopEnd = end + ev.shopDays * DAY;
  if (now >= ev.start && now < end) return { phase: 'open', ends: end };
  if (now >= end && now < shopEnd) return { phase: 'shop', ends: shopEnd };
  return null;
}
// 開催中・交換所だけのイベントを全部 [{ ev, phase, ends }]。始まりの新しい順(交換所は重なっても全部開けるように。2026-12-27)
export const eventStates = (now, list = EVENTS) => list
  .map(ev => { const p = phaseOf(ev, now); return p && { ev, ...p }; })
  .filter(Boolean)
  .sort((a, b) => b.ev.start - a.ev.start);
// 今のイベント { ev, phase, ends }。開催中を優先
export function eventState(now, list = EVENTS) {
  let shop = null;
  for (const ev of list) {
    const p = phaseOf(ev, now);
    if (p?.phase === 'open') return { ev, ...p };
    if (p && !shop) shop = { ev, ...p };
  }
  return shop;
}

const blank = () => ({ medals: 0, boss: { lv: 1, hp: null }, attempts: 0, damage: 0, kills: 0, withLimited: 0, gachaPulls: 0, claimed: [], bought: {}, firstKills: [] });
function normalizeOne(raw) {
  const r = isObj(raw) ? raw : {};
  const b = isObj(r.boss) ? r.boss : {};
  const bought = {};
  if (isObj(r.bought)) for (const [k, v] of Object.entries(r.bought)) if (k !== '__proto__' && Number.isInteger(v) && v > 0) bought[k] = v;
  return {
    ...r,
    medals: nat(r.medals), attempts: nat(r.attempts), damage: nat(r.damage), kills: nat(r.kills), withLimited: nat(r.withLimited), gachaPulls: nat(r.gachaPulls),
    boss: { lv: Number.isInteger(b.lv) && b.lv >= 1 ? b.lv : 1, hp: Number.isInteger(b.hp) && b.hp >= 1 ? b.hp : null },
    claimed: Array.isArray(r.claimed) ? [...new Set(r.claimed.filter(x => typeof x === 'string'))] : [],
    bought,
    firstKills: Array.isArray(r.firstKills) ? [...new Set(r.firstKills.filter(x => Number.isInteger(x) && x >= 1))] : [],
    // みんなで倒すレイド(2026-12-25): 自分の累計・まだ送れていない分・受け取ったみんなの報酬の Lv・順位の報酬を受け取ったか・最後に送った時刻
    ...(r.guideSeen === true ? { guideSeen: true } : {}),
    raidDamage: nat(r.raidDamage), raidBest: nat(r.raidBest), pendingDamage: nat(r.pendingDamage),
    commonClaimed: Array.isArray(r.commonClaimed) ? [...new Set(r.commonClaimed.filter(x => Number.isInteger(x) && x >= 1))] : [],
    rankClaimed: r.rankClaimed === true, bestClaimed: r.bestClaimed === true, lastSent: nat(r.lastSent),
    // 送った回数(サーバーの seq と同じ)と、送っている途中の分(二重に足さないため)
    sentSeq: nat(r.sentSeq),
    inflight: isObj(r.inflight) && Number.isInteger(r.inflight.seq) && r.inflight.seq >= 1 && Number.isInteger(r.inflight.delta) && r.inflight.delta >= 1
      ? { seq: r.inflight.seq, delta: r.inflight.delta } : null,
  };
}
// 知っているイベントは整え、知らないイベント(新しい版のもの)はそのまま残す
export function normalizeEvents(raw) {
  const out = {};
  if (isObj(raw)) for (const [id, v] of Object.entries(raw)) if (id !== '__proto__') out[id] = eventOf(id) ? normalizeOne(v) : v;
  return out;
}
export const evSave = (save, ev) => normalizeOne(save?.events?.[ev.id] ?? blank());
export const putEv = (save, ev, st) => ({ ...save, events: { ...normalizeEvents(save.events), [ev.id]: st } });

// ---- 強敵 ----
export function bossFighter(ev, lv) {
  const base = CHARACTERS[ev.boss].base, k = Math.max(0, lv - 1);
  const stats = { ...base };
  for (const s of ['hp', 'atk', 'def']) stats[s] = Math.round(base[s] * ev.grow[s] ** k);
  return { charId: ev.boss, stats, level: lv };
}
export function bossHpLeft(save, ev) {
  const st = evSave(save, ev), full = bossFighter(ev, st.boss.lv).stats.hp;
  return st.boss.hp == null ? full : Math.min(full, st.boss.hp);
}

// ---- メダル ----
// ids: 挑んだ編成(手持ちの id)。特効は足し算、覚醒1段階ごとに boostPerAwaken
export function medalsFor(save, ev, { damage, killed, ids }) {
  const base = Math.floor(Math.max(0, damage | 0) / ev.medal.per) + (killed ? ev.medal.killBonus : 0);
  let bonus = 0;
  for (const id of ids || []) {
    if (!Object.hasOwn(ev.boost, id)) continue;
    bonus += ev.boost[id] + (save.roster?.[id]?.awaken || 0) * ev.boostPerAwaken;
  }
  const bonusPct = Math.round(bonus * 100);
  return { base, bonusPct, total: Math.floor(base * (100 + bonusPct) / 100) };
}

// 1回の挑戦の精算。{ save, medals, firstKill: { lv, medals, stones } | null }
// killed: バトルで強敵を倒した。倒していなければ HP は最低 1 残る
export function settleAttempt(save, ev, { damage, killed, ids }) {
  const st = evSave(save, ev), dmg = Math.max(0, Math.floor(damage) || 0);
  const medals = medalsFor(save, ev, { damage: dmg, killed, ids });
  // すぐ降参(ダメージ 0・撃破なし)は数えない。挑戦回数のミッションを降参の連打で取れないように(2026-12-16 レビュー)
  if (!killed && dmg === 0) return { save, medals, firstKill: null };
  const lv = st.boss.lv;
  let next = { ...st, attempts: st.attempts + 1, damage: st.damage + dmg, medals: st.medals + medals.total,
    withLimited: st.withLimited + ((ids || []).some(id => CHARACTERS[id]?.limited === ev.id) ? 1 : 0) };
  let firstKill = null, stones = 0;
  if (killed) {
    next = { ...next, kills: st.kills + 1, boss: { lv: lv + 1, hp: null } };
    const f = ev.firstKill;   // 初撃破の報酬が無いイベントもある
    if (f && !st.firstKills.includes(lv)) {
      stones = lv % f.every === 0 && lv <= f.until ? f.stones : 0;
      firstKill = { lv, medals: lv * f.perLv, stones };
      next = { ...next, medals: next.medals + firstKill.medals, firstKills: [...st.firstKills, lv] };
    }
  } else {
    next = { ...next, boss: { lv, hp: Math.max(1, bossHpLeft(save, ev) - dmg) } };
  }
  const out = putEv(save, ev, next);
  return { save: stones ? { ...out, stones: out.stones + stones } : out, medals, firstKill };
}
// 限定ガチャを引いた回数(ミッション用)
export const countGachaPulls = (save, ev, n) => { const st = evSave(save, ev); return putEv(save, ev, { ...st, gachaPulls: st.gachaPulls + n }); };

// ---- ミッション ----
const progressOf = (st, kind) => ({ attempts: st.attempts, beaten: st.boss.lv - 1, damage: st.damage, withLimited: st.withLimited, gachaPulls: st.gachaPulls }[kind] ?? 0);
// レイドは相手を「ボス」と呼ぶ(2026-12-30)
const MISSION_TEXT = { attempts: (n, foe) => `${foe}に ${n}回 挑む`, beaten: (n, foe) => `${foe} Lv${n} を倒す`, damage: n => `累計 ${n.toLocaleString('ja-JP')} ダメージ`,
  withLimited: n => `限定キャラを編成して ${n}回 挑む`, gachaPulls: n => `限定ガチャを ${n}回 引く` };
export function missionStatus(save, ev) {
  const st = evSave(save, ev);
  return ev.missions.map(m => {
    const p = progressOf(st, m.kind);
    return { ...m, text: MISSION_TEXT[m.kind](m.goal, ev.kind === 'raid' ? 'ボス' : '強敵'), progress: Math.min(p, m.goal), done: p >= m.goal, claimed: st.claimed.includes(m.id) };
  });
}
function giveReward(save, ev, reward) {
  let s = save;
  if (reward.medals) { const st = evSave(s, ev); s = putEv(s, ev, { ...st, medals: st.medals + reward.medals }); }
  if (reward.stones) s = { ...s, stones: s.stones + reward.stones };
  if (reward.cosmetic) s = grantCosmetic(s, reward.cosmetic);
  return s;
}
export function claimMission(save, ev, id) {
  const m = missionStatus(save, ev).find(x => x.id === id);
  if (!m || !m.done || m.claimed) return save;
  const st = evSave(save, ev);
  return giveReward(putEv(save, ev, { ...st, claimed: [...st.claimed, id] }), ev, m.reward);
}
export function claimAll(save, ev) {
  let s = save, count = 0;
  for (const m of missionStatus(save, ev)) if (m.done && !m.claimed) { s = claimMission(s, ev, m.id); count++; }
  return { save: s, count };
}

// ---- 交換所 ----
export function exchangeItems(save, ev) {
  const st = evSave(save, ev);
  return ev.exchange.map(x => {
    const bought = st.bought[x.id] || 0;
    return { ...x, base: x.price, bought, price: x.price + (x.step || 0) * bought, left: Math.max(0, x.limit - bought) };
  });
}
// count 個まとめて交換したときのメダル(step があれば1個ごとに値上がり)
export const exchangeCost = (x, count) => count * x.price + (x.step || 0) * count * (count - 1) / 2;
export const visibleMissions = (save, ev) => missionStatus(save, ev).filter(m => !m.claimed);
export const visibleExchange = (save, ev) => exchangeItems(save, ev).filter(x => x.left > 0);

export function exchangeMax(x, medals) {
  if (!x.step) return Math.min(x.left, Math.floor(medals / x.price));
  let n = 0;
  while (n < x.left && exchangeCost(x, n + 1) <= medals) n++;
  return n;
}

// 交換する。交換所が閉じている・メダル不足・上限なら同じ save
// deepReady: false = 深層解放を出していない版(深層の雫は交換できない。画面でも出さない)
export function exchange(save, ev, id, now, count = 1, { deepReady = true } = {}) {
  if (!phaseOf(ev, now)) return save;
  const x = exchangeItems(save, ev).find(i => i.id === id);
  if (x?.kind === 'drops' && !deepReady) return save;
  const st = evSave(save, ev);
  if (!x || !Number.isSafeInteger(count) || count < 1 || count > exchangeMax(x, st.medals)) return save;
  let s = putEv(save, ev, { ...st, medals: st.medals - exchangeCost(x, count), bought: { ...st.bought, [id]: (st.bought[id] || 0) + count } });
  if (x.kind === 'char') s = grantCharacter(s, x.target);
  else if (x.kind === 'stone') s = addStone(s, x.target, count);
  else if (x.kind === 'candy') s = { ...s, candy: (s.candy || 0) + x.amount * count };
  else if (x.kind === 'stones') s = { ...s, stones: s.stones + x.amount * count };
  else if (x.kind === 'shards') s = { ...s, shards: (s.shards || 0) + x.amount * count };
  else if (x.kind === 'drops') s = { ...s, drops: (s.drops || 0) + x.amount * count };
  else if (x.kind === 'cosmetic') s = grantCosmetic(s, x.target);
  return s;
}

// 降参でも、それまでに削った HP を反映する。
export function settleRaidBattle(save, ev, st, startHp, ids) {
  const b = st.units.find(u => u.side === 'B');
  const killed = st.winner === 'A';
  const damage = killed ? startHp : Math.max(0, startHp - b.hp);
  return { damage, killed, ...settleAttempt(save, ev, { damage, killed, ids }) };
}
