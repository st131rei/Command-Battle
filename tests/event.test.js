import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, DAY, jst } from '../src/data/events.js';
import { CHARACTERS } from '../src/data/characters.js';
import {
  eventState, eventOf, normalizeEvents, evSave, bossFighter, bossHpLeft, medalsFor, settleAttempt,
  visibleMissions, visibleExchange, missionStatus, claimMission, claimAll, exchangeItems, exchangeMax, exchange, countGachaPulls,
} from '../src/game/event.js';
import { newSave, normalize, newOwned } from '../src/game/save.js';
import { cosmeticsOf } from '../src/game/shop.js';

const START = jst(2026, 12, 20);
const EV = { ...EVENTS[0], start: START };
const LIST = [EV];
const rich = (m = 100000) => ({ ...newSave(), events: { w1: { ...evSave(newSave(), EV), medals: m } } });

test('イベント: 開始日が決まっていなければ開催しない', () => {
  assert.equal(eventState(Date.now(), [{ ...EVENTS[0], start: null }]), null);
});

test('イベント: 5日間開催、終了から3日間は交換所だけ。境目ちょうど', () => {
  assert.equal(eventState(START - 1, LIST), null);
  assert.equal(eventState(START, LIST).phase, 'open');
  assert.equal(eventState(START + 5 * DAY - 1, LIST).phase, 'open');
  assert.equal(eventState(START + 5 * DAY, LIST).phase, 'shop');
  assert.equal(eventState(START + 8 * DAY - 1, LIST).phase, 'shop');
  assert.equal(eventState(START + 8 * DAY, LIST), null);
  assert.equal(eventState(START, LIST).ev.id, 'w1');
  assert.equal(eventState(START, LIST).ends, START + 5 * DAY);
  assert.equal(eventState(START + 5 * DAY, LIST).ends, START + 8 * DAY);
});

test('イベント: 壊れた events は空の状態に。知らないイベントの項目は残す', () => {
  for (const raw of [undefined, 5, [], { w1: 'x' }, { w1: { medals: -3, boss: { lv: 0, hp: 'a' }, claimed: 'x', bought: [], firstKills: [1, 'a', 1] } }]) {
    const n = normalizeEvents(raw);
    const w = n.w1 ? n.w1 : evSave({ events: n }, EV);
    assert.equal(w.medals, 0);
    assert.deepEqual(w.boss, { lv: 1, hp: null });
    assert.ok(Array.isArray(w.claimed));
  }
  assert.deepEqual(normalizeEvents({ w1: { firstKills: [1, 'a', 1, 2] } }).w1.firstKills, [1, 2]);
  assert.deepEqual(normalizeEvents({ zz: { medals: 5 } }).zz, { medals: 5 });
  // セーブの normalize を通っても残る(書き出し・読み込み)
  const s = rich(77);
  assert.equal(evSave(normalize(JSON.parse(JSON.stringify(s))), EV).medals, 77);
  // 項目が無い古いセーブには作らない
  assert.ok(!('events' in normalize(newSave())));
});

test('強敵: Lv で HP・攻撃・防御が伸びる(ほかはそのまま)', () => {
  const b = CHARACTERS['boss-w1'].base;
  const f1 = bossFighter(EV, 1), f3 = bossFighter(EV, 3);
  assert.equal(f1.charId, 'boss-w1');
  assert.deepEqual(f1.stats, b);
  assert.equal(f1.level, 1);
  assert.equal(f3.stats.hp, Math.round(b.hp * EV.grow.hp ** 2));
  assert.equal(f3.stats.atk, Math.round(b.atk * EV.grow.atk ** 2));
  assert.equal(f3.stats.def, Math.round(b.def * EV.grow.def ** 2));
  assert.equal(f3.stats.spd, b.spd);
});

test('メダル: ダメージ 50 ごとに 1、撃破 +30。特効は足し算・覚醒で +5%ずつ', () => {
  const save = { ...newSave(), roster: { 'sugai-ssr-w1': { ...newOwned(), awaken: 2 }, 'kinpara-sr-w1': newOwned() } };
  assert.deepEqual(medalsFor(save, EV, { damage: 3299, killed: false, ids: ['nakata-sr'] }), { base: 65, bonusPct: 0, total: 65 });
  assert.deepEqual(medalsFor(save, EV, { damage: 3000, killed: true, ids: [] }), { base: 90, bonusPct: 0, total: 90 });
  const m = medalsFor(save, EV, { damage: 10000, killed: false, ids: ['sugai-ssr-w1', 'kinpara-sr-w1', 'nakata-sr'] });
  assert.equal(m.bonusPct, 90);   // 50 + 10(覚醒2) + 30
  assert.equal(m.total, Math.floor(200 * 1.9));
});

test('挑戦の精算: 削った HP は次に持ち越し、撃破で Lv が上がり満タンに。初撃破は1回だけ', () => {
  let s = newSave();
  const full = bossFighter(EV, 1).stats.hp;
  assert.equal(bossHpLeft(s, EV), full);
  let r = settleAttempt(s, EV, { damage: 2000, killed: false, ids: ['nakata-sr'] });
  s = r.save;
  assert.equal(bossHpLeft(s, EV), full - 2000);
  assert.equal(evSave(s, EV).attempts, 1);
  assert.equal(evSave(s, EV).damage, 2000);
  assert.equal(evSave(s, EV).medals, 40);
  assert.equal(r.firstKill, null);
  r = settleAttempt(s, EV, { damage: full - 2000, killed: true, ids: ['sugai-ssr-w1'] });
  s = r.save;
  assert.equal(evSave(s, EV).boss.lv, 2);
  assert.equal(bossHpLeft(s, EV), bossFighter(EV, 2).stats.hp);
  assert.deepEqual(r.firstKill, { lv: 1, medals: 20, stones: 0 });
  assert.equal(evSave(s, EV).withLimited, 1);
  assert.equal(evSave(s, EV).kills, 1);
  // ダメージが残り以上でも倒していなければ HP 1 で残る(倒したかはバトルが決める)
  const t = settleAttempt(newSave(), EV, { damage: 999999, killed: false, ids: [] }).save;
  assert.equal(bossHpLeft(t, EV), 1);
  // 負のダメージ・小数は 0 / 切り捨て
  assert.equal(evSave(settleAttempt(newSave(), EV, { damage: -5, killed: false, ids: [] }).save, EV).damage, 0);
});

test('初撃破: Lv5・10・15・20 で星片 100、Lv25 は無し', () => {
  for (const [lv, stones] of [[5, 100], [10, 100], [20, 100], [25, 0], [4, 0]]) {
    const s = { ...newSave(), events: { w1: { ...evSave(newSave(), EV), boss: { lv, hp: 1 } } } };
    const r = settleAttempt(s, EV, { damage: 1, killed: true, ids: [] });
    assert.deepEqual(r.firstKill, { lv, medals: lv * 20, stones }, String(lv));
    assert.equal(r.save.stones, s.stones + stones);
  }
});

test('ミッション: 達成すると受け取れ、二重には受け取れない。まとめて受け取る', () => {
  let s = settleAttempt(newSave(), EV, { damage: 100, killed: false, ids: [] }).save;
  const st = missionStatus(s, EV);
  const t1 = st.find(m => m.id === 'try-1');
  assert.ok(t1.done && !t1.claimed);
  assert.ok(!st.find(m => m.id === 'try-3').done);
  const before = evSave(s, EV).medals;
  s = claimMission(s, EV, 'try-1');
  assert.equal(evSave(s, EV).medals, before + 30);
  assert.equal(claimMission(s, EV, 'try-1'), s);
  assert.equal(claimMission(s, EV, 'try-3'), s);   // 未達成
  assert.equal(claimMission(s, EV, 'nope'), s);
  // 限定ガチャ 10回で称号
  let g = countGachaPulls(newSave(), EV, 10);
  const r = claimAll(g, EV);
  assert.equal(r.count, 1);
  assert.ok(cosmeticsOf(r.save).owned.includes('t-w1-entry'));
  assert.equal(claimAll(r.save, EV).count, 0);
});

test('ミッション: 倒した強敵の Lv・累計ダメージ(星片の報酬)', () => {
  const s = { ...newSave(), events: { w1: { ...evSave(newSave(), EV), boss: { lv: 4, hp: null }, damage: 50000 } } };
  const st = missionStatus(s, EV);
  assert.ok(st.find(m => m.id === 'beat-3').done);
  assert.ok(!st.find(m => m.id === 'beat-5').done);
  const n = claimMission(s, EV, 'dmg-50000');
  assert.equal(n.stones, s.stones + 100);
});

test('交換所: 本体は手持ちに、持っていれば覚醒石。上限・メダル不足・閉じた後は交換できない', () => {
  const now = START + DAY;
  let s = rich(1000);
  s = exchange(s, EV, 'x-kinpara', now);
  assert.ok(s.roster['kinpara-sr-w1']);
  assert.equal(evSave(s, EV).medals, 700);
  assert.equal(exchange(s, EV, 'x-kinpara', now), s);   // 上限1
  assert.equal(exchangeItems(s, EV).find(x => x.id === 'x-kinpara').left, 0);
  // すでに持っている本体を交換すると覚醒石
  let t = { ...rich(5000), roster: { 'sugai-ssr-w1': newOwned() } };
  t = exchange(t, EV, 'x-sugai', now);
  assert.equal(t.awakenStones['sugai-ssr-w1'], 1);
  // メダル不足
  const poor = rich(299);
  assert.equal(exchange(poor, EV, 'x-kinpara', now), poor);
  // 星片・聖晶・見た目
  let u = rich(1000);
  u = exchange(u, EV, 'x-stones', now); assert.equal(u.stones, newSave().stones + 100);
  u = exchange(u, EV, 'x-shards', now); assert.equal(u.shards, 10);
  let d = rich(1200);
  for (let i = 1; i <= 3; i++) {
    d = exchange(d, EV, 'x-drops', now);
    assert.equal(d.drops, i);
    assert.equal(evSave(d, EV).medals, 1200 - 300 * i);
  }
  assert.equal(exchange(d, EV, 'x-drops', now), d);
  u = exchange(u, EV, 'x-mat', now); assert.ok(cosmeticsOf(u).owned.includes('mat-w1'));
  // 延長期間は交換できる、その後はできない
  assert.notEqual(exchange(rich(1000), EV, 'x-stones', START + 5 * DAY), undefined);
  assert.equal(evSave(exchange(rich(1000), EV, 'x-stones', START + 5 * DAY), EV).medals, 960);
  const late = rich(1000);
  assert.equal(exchange(late, EV, 'x-stones', START + 8 * DAY), late, 'closed');
  assert.equal(exchange(late, EV, 'x-stones', START - 1), late, 'before');
});

test('eventOf: id からイベント', () => {
  assert.equal(eventOf('w1').name, 'ウィンターカップ');
  assert.equal(eventOf('zz'), null);
});

test('レビュー: すぐ降参(ダメージ 0・撃破なし)は挑戦の回数に入らない', () => {
  const s0 = newSave();
  const r = settleAttempt(s0, EV, { damage: 0, killed: false, ids: ['sugai-ssr-w1'] });
  assert.equal(evSave(r.save, EV).attempts, 0);
  assert.equal(evSave(r.save, EV).withLimited, 0);
  assert.equal(r.medals.total, 0);
  const r2 = settleAttempt(s0, EV, { damage: 10, killed: false, ids: ['sugai-ssr-w1'] });
  assert.equal(evSave(r2.save, EV).attempts, 1);
  assert.equal(evSave(r2.save, EV).withLimited, 1);
});

test('飴はメダルの数まで交換でき、交換後も上限なし', () => {
  const s = { ...rich(83), candy: 7 };
  const candy = save => exchangeItems(save, EV).find(x => x.id === 'x-candy');
  assert.equal(exchangeMax(candy(s), 83), 83);
  for (const n of [0, -1, 1.5, NaN, Infinity, 84]) {
    assert.equal(exchange(s, EV, 'x-candy', START, n), s);
  }
  assert.equal(exchange(s, EV, 'x-candy', START + 8 * DAY, 2), s);
  const next = exchange(s, EV, 'x-candy', START, 83);
  assert.equal(s.candy, 7);
  assert.equal(next.candy, 90);
  assert.equal(evSave(next, EV).medals, 0);
  assert.equal(candy(next).left, Infinity);
  assert.equal(exchange(next, EV, 'x-candy', START), next);
});

test('まとめて交換するときはメダルと残り回数の両方を守る', () => {
  const s = rich(119);
  const item = exchangeItems(s, EV).find(x => x.id === 'x-stones');
  assert.equal(exchangeMax(item, 119), 2);
  assert.equal(exchange(s, EV, item.id, START, 3), s);
  const next = exchange(s, EV, item.id, START, 2);
  assert.equal(next.stones, s.stones + 200);
  assert.equal(evSave(next, EV).medals, 39);
  const t = exchange(rich(), EV, 'x-kinpara-stone', START, 7);
  assert.equal(t.awakenStones['kinpara-sr-w1'], 7);
  const stone = exchangeItems(t, EV).find(x => x.id === 'x-kinpara-stone');
  assert.equal(exchangeMax(stone, evSave(t, EV).medals), 2);
  assert.equal(exchange(t, EV, stone.id, START, 3), t);
});

test('受取済みと交換上限の品だけを隠す', () => {
  const save = rich(0);
  Object.assign(save.events.w1, { attempts: 3, claimed: ['try-1'], bought: { 'x-kinpara': 1 } });
  const missions = visibleMissions(save, EV);
  assert.deepEqual(missions.slice(0, 2).map(m => [m.id, m.done]), [['try-3', true], ['try-5', false]]);
  const items = visibleExchange(save, EV);
  assert.deepEqual(items.map(x => x.id), EV.exchange.slice(1).map(x => x.id));
  assert.equal(items.find(x => x.kind === 'candy').left, Infinity);
});

// ---- みんなで倒すレイドボス dog1(2026-12-25) ----
import { validateData } from '../src/data/validate.js';
import { banners } from '../src/game/gacha.js';
test('dog1: 12/31 から8日+3日、ボスと子分4種、報酬の表が設計どおり', () => {
  const ev = EVENTS.find(e => e.id === 'dog1');
  assert.ok(ev);
  assert.equal(ev.kind, 'raid');
  assert.equal(ev.start, jst(2026, 12, 31));
  assert.deepEqual([ev.days, ev.shopDays, ev.maxTurns], [8, 3, 15]);
  assert.equal(ev.start + ev.days * DAY, jst(2027, 1, 8));
  assert.ok(CHARACTERS[ev.boss]?.hidden && CHARACTERS[ev.boss].boss);
  assert.deepEqual(ev.minions, ['dog-chihuahua', 'dog-shiba', 'dog-dachs', 'dog-pome']);
  for (const id of ev.minions) assert.ok(CHARACTERS[id]?.hidden, id);
  assert.equal(ev.raid.exposedTake, 1.5);
  assert.deepEqual(ev.rankRewards, [
    { upTo: 1, someday: 1, ssrTicket: 1, drops: 3, stones: 500 },
    { upTo: 2, someday: 1, ssrTicket: 1, drops: 2, stones: 400 },
    { upTo: 3, someday: 1, ssrTicket: 1, drops: 2, stones: 300 },
    { upTo: 5, someday: 1, drops: 1, stones: 200 },
    { upTo: 10, someday: 1, stones: 150 },
    { upTo: Infinity, someday: 1, stones: 100 },
  ]);
  assert.deepEqual(ev.commonRewards, Array.from({ length: 10 }, (_, i) => (i + 1) % 5 ? { lv: i + 1, stones: 100 } : { lv: i + 1, stones: 300, drops: 1 }));
  assert.deepEqual(ev.boost, { 'matsumura-ssr-dog': 0.5 });
  assert.deepEqual(validateData(CHARACTERS), []);
});
test('dog1 の開催中もガチャの一覧が壊れない(限定ガチャは出さない)', () => {
  const ev = { ...EVENTS.find(e => e.id === 'dog1'), start: jst(2027, 1, 10) };
  const list = banners(jst(2027, 1, 11), [ev]);
  assert.ok(list.length > 0);
  assert.ok(!list.some(b => b.id === 'limited'));
});

test('イベントのメダルが小数なら切り捨て(0 にしない)。負・NaN は 0', () => {
  const ev = EVENTS[0];
  const n = normalize({ ...newSave(), events: { [ev.id]: { medals: 1234.5, damage: 99.9 } } });
  assert.equal(n.events[ev.id].medals, 1234);
  assert.equal(n.events[ev.id].damage, 99);
  assert.equal(normalize({ ...newSave(), events: { [ev.id]: { medals: -3 } } }).events[ev.id].medals, 0);
  assert.equal(normalize({ ...newSave(), events: { [ev.id]: { medals: NaN } } }).events[ev.id].medals, 0);
});

import { eventStates } from '../src/game/event.js';
test('eventStates: 開催中と交換所だけのイベントを全部(新しい順)。重なっても前のイベントの交換所に行ける', () => {
  const dog = { ...EVENTS[1], start: jst(2026, 12, 25) };
  const list = [EV, dog];
  const at = Date.parse('2026-12-27T12:00:00+09:00');   // w1 は交換所だけ、dog1 は開催中
  assert.equal(eventState(at, list).ev.id, 'dog1');   // 画面のイベントは今までどおり開催中を優先
  const all = eventStates(at, list);
  assert.deepEqual(all.map(e => [e.ev.id, e.phase]), [['dog1', 'open'], ['w1', 'shop']]);
  assert.equal(all[1].ends, START + 8 * DAY);
  // w1 の交換所で交換できる
  const s = exchange(rich(), EV, 'x-stones', at);
  assert.notEqual(s, rich());
  assert.deepEqual(eventStates(START - 1, list), []);
  assert.deepEqual(eventStates(START + 8 * DAY, [EV]), []);
});

test('交換所: 深層解放がまだの版(deepReady: false)では雫を交換できない', () => {
  const now = START + DAY;
  const s = rich();
  assert.equal(exchange(s, EV, 'x-drops', now, 1, { deepReady: false }), s);
  assert.equal(exchange(s, EV, 'x-drops', now, 1, { deepReady: true }).drops, 1);
  assert.notEqual(exchange(s, EV, 'x-stones', now, 1, { deepReady: false }), s);
});

test('settleAttempt: 初撃破の報酬が無いイベントでも、撃破を数えて落ちない', () => {
  const { firstKill, ...noFirst } = EV;
  const r = settleAttempt(newSave(), noFirst, { damage: 999999, killed: true, ids: [] });
  assert.equal(r.firstKill, null);
  assert.equal(evSave(r.save, noFirst).kills, 1);
  assert.equal(evSave(r.save, noFirst).boss.lv, 2);
});

test('交換所: step のある品は交換するほど値上がり', () => {
  const ev = EVENTS.find(e => e.id === 'dog1');
  const x = exchangeItems(newSave(), ev).find(i => i.id === 'x-drops');
  assert.equal(x.price, 300);
  assert.equal(exchangeMax(x, 300 + 400 + 500), 3);
  assert.equal(exchangeMax(x, 300 + 400 + 499), 2);
});

test('交換所: 値上がりする品をまとめて交換するとメダルは合計を引く', () => {
  const ev = EVENTS.find(e => e.id === 'dog1');
  let s = { ...newSave(), events: { dog1: { ...evSave(newSave(), ev), medals: 5000 } } };
  const now = Number.isFinite(ev.start) ? ev.start + 1000 : ev.devStart + 1000;
  const run = { ...ev, start: ev.start ?? ev.devStart };
  s = exchange(s, run, 'x-drops', now, 3);
  assert.equal(evSave(s, run).medals, 5000 - 1200);
  assert.equal(exchangeItems(s, run).find(i => i.id === 'x-drops').price, 600);
});
