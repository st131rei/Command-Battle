import { BALANCE } from '../data/balance.js';
import { DAY } from '../data/events.js';
import { CHARACTERS } from '../data/characters.js';
import { evSave, putEv, medalsFor } from './event.js';

// みんなで倒すレイドボス(2026-12-25)の計算。DOM・通信に触れない
// 設計: docs/superpowers/specs/2026-12-25-dog-raid-design.md

// 日本時間の挑戦開始日に固定する
export function raidOptions(ev, lv, now) {
  const { weaknesses, statStep, takeStep, exposedTake } = ev.raid;
  const day = ms => Math.floor((ms + 9 * 3600000) / DAY);
  const elapsed = day(now) - day(ev.start ?? ev.devStart);
  return { raid: true, lastTurn: ev.maxTurns, exposedTake,
    raidStats: Object.fromEntries(Object.entries(statStep).map(([key, step]) => [key, 1 + step * (lv - 1)])),
    raidTake: 1 + takeStep * (lv - 1),
    weakness: weaknesses[((elapsed % weaknesses.length) + weaknesses.length) % weaknesses.length] };
}

export const raidFullHp = (ev, lv) => Math.round(ev.raid.hp * ev.raid.grow ** (lv - 1));
// 全員の合計ダメージ total から、今のボスの Lv・その Lv の最大 HP・残り HP
export function raidBoss(ev, total) {
  let rest = Math.max(0, Math.floor(total) || 0), lv = 1;
  for (;;) {
    const full = raidFullHp(ev, lv);
    if (rest < full) return { lv, full, left: full - rest };
    rest -= full;
    lv++;
  }
}

// 挑戦の相手: [ボス(Lv の HP、始まりは残り HP), 子分2匹]。子分は ev.minions から重ならないように選ぶ
export function raidFoes(ev, lv, left, rng) {
  const full = raidFullHp(ev, lv);
  const boss = { charId: ev.boss, stats: { ...CHARACTERS[ev.boss].base, hp: full }, level: lv, hp: Math.max(1, Math.min(full, left)) };
  const pool = [...ev.minions], picked = [];
  for (let i = 0; i < BALANCE.raid.minions && pool.length; i++) picked.push(pool.splice(Math.min(pool.length - 1, Math.floor(rng() * pool.length)), 1)[0]);
  return [boss, ...picked.map(id => ({ charId: id, stats: { ...CHARACTERS[id].base } }))];
}

// 1回の挑戦の精算。数えるのはボスへのダメージだけ。倒したら startHp(残り HP)ぶん
// ボスにダメージ 0 なら数えない(すぐ降参の連打でミッションを取れないように)
export function settleSharedRaid(save, ev, state, startHp, ids) {
  const b = state.units.find(u => u.side === 'B' && u.charId === ev.boss);
  const killed = !!b && !b.alive;
  // 実際に削った量(回復で戻った分も数える)。倒したら少なくとも残り HP ぶん
  const lost = b?.lost ?? Math.max(0, startHp - (b?.hp ?? startHp));
  const damage = killed ? Math.max(startHp, lost) : lost;
  const medals = medalsFor(save, ev, { damage, killed: false, ids });
  if (killed) {
    // とどめは特効にかかわらず固定
    medals.base += ev.medal.killBonus;
    medals.total += ev.medal.killBonus;
  }
  if (damage <= 0) return { save, damage: 0, killed: false, medals };
  const st = evSave(save, ev);
  const next = { ...st, attempts: st.attempts + 1, damage: st.damage + damage, medals: st.medals + medals.total,
    kills: st.kills + (killed ? 1 : 0),
    withLimited: st.withLimited + ((ids || []).some(id => Object.hasOwn(ev.boost, id)) ? 1 : 0),
    raidDamage: st.raidDamage + damage, raidBest: Math.max(st.raidBest, damage), pendingDamage: st.pendingDamage + damage };
  const rewarded = killed ? { ...save, stones: (save.stones ?? 0) + ev.medal.killStones } : save;
  return { save: putEv(rewarded, ev, next), damage, killed, medals };
}

// 順位 = 自分より多くダメージを与えた人の数 + 1。ダメージ 0 は参加していないので 0
export const rankOf = (myDamage, higherCount) => (myDamage > 0 ? higherCount + 1 : 0);

// 順位の報酬。参加していなければ null
export function rankReward(ev, rank, field = 'damage') {
  if (!(rank >= 1)) return null;
  const r = (field === 'best' ? ev.bestRewards : ev.rankRewards).find(x => rank <= x.upTo);
  return { someday: r.someday || 0, ssrTicket: r.ssrTicket || 0, drops: r.drops || 0, stones: r.stones || 0 };
}

// 順位の報酬が決まる時刻: 開催の終わりの翌日 0:00(終わってからの1日で、ズルの記録を消せるように)
export const rankFinalAt = ev => ev.start + (ev.days + 1) * DAY;

// みんなの報酬。倒した Lv まで、参加した人(ダメージ1以上)が受け取れる
export function commonStatus(save, ev, total) {
  const st = evSave(save, ev), beaten = raidBoss(ev, total).lv - 1;
  return ev.commonRewards.map(c => ({ ...c, done: st.raidDamage > 0 && beaten >= c.lv, claimed: st.commonClaimed.includes(c.lv) }));
}
export function claimCommon(save, ev, total, lv) {
  const c = commonStatus(save, ev, total).find(x => x.lv === lv);
  if (!c || !c.done || c.claimed) return save;
  const st = evSave(save, ev);
  const s = putEv(save, ev, { ...st, commonClaimed: [...st.commonClaimed, lv] });
  return { ...s, stones: s.stones + (c.stones || 0), drops: (s.drops || 0) + (c.drops || 0) };
}

// ランキングの行。top はダメージの多い順。同じダメージは同じ順位
export function rankRows(top, myUid, field = 'damage') {
  let rank = 0;
  return top.filter(p => p[field] > 0).map((p, i, rows) => {
    if (!i || rows[i - 1][field] !== p[field]) rank = i + 1;
    return { uid: p.uid, rank, name: p.name || '名前なし', damage: p[field], me: p.uid === myUid };
  });
}

// 順位の報酬をプレゼントBOXに積む(順位が決まったあと1回だけ)。rank 0(参加なし)は受け取った印だけ
// ただし rank 0 でも、まだサーバーへ送れていない自分のダメージがあれば印を付けない(参加したのに報酬なしで閉じないように)
export function rankGift(save, ev, rank, now, field = 'damage') {
  const best = field === 'best';
  const claimed = best ? 'bestClaimed' : 'rankClaimed';
  const st = evSave(save, ev);
  if (now < rankFinalAt(ev) || st[claimed]) return save;
  const items = rankReward(ev, rank, field);
  if (!items && (st.pendingDamage > 0 || st.inflight)) return save;
  const s = putEv(save, ev, { ...st, [claimed]: true });
  if (!items) return s;
  const gift = { id: `${best ? 'best' : 'rank'}-${ev.id}`, title: `${best ? '1回の最高' : 'ランキング'}の報酬(${rank}位)`, items };
  return { ...s, boxGifts: [...(s.boxGifts ?? []).filter(g => g.id !== gift.id), gift] };
}
