import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, DAY, jst } from '../src/data/events.js';
import { newSave } from '../src/game/save.js';
import { evSave, normalizeEvents } from '../src/game/event.js';
import { raidBoss, rankOf, rankReward, commonStatus, claimCommon, rankFinalAt } from '../src/game/raid.js';

const EV = { ...EVENTS.find(e => e.id === 'dog1'), start: jst(2027, 1, 10) };
const HP = EV.raid.hp, G = EV.raid.grow;
const withDamage = (d, extra = {}) => ({ ...newSave(), events: { dog1: { ...evSave(newSave(), EV), raidDamage: d, ...extra } } });

test('raidBoss: 合計からLvと残りHP。あふれた分は次のLvに入る', () => {
  assert.deepEqual(raidBoss(EV, 0), { lv: 1, full: HP, left: HP });
  assert.deepEqual(raidBoss(EV, HP - 1), { lv: 1, full: HP, left: 1 });
  const l2 = Math.round(HP * G);
  assert.deepEqual(raidBoss(EV, HP), { lv: 2, full: l2, left: l2 });
  assert.deepEqual(raidBoss(EV, HP + 10), { lv: 2, full: l2, left: l2 - 10 });
  const l3 = Math.round(HP * G * G);
  assert.deepEqual(raidBoss(EV, HP + l2 + 5), { lv: 3, full: l3, left: l3 - 5 });
});

test('rankOf: 自分より多い人の数+1。ダメージ0は参加なしで0', () => {
  assert.equal(rankOf(100, 0), 1);
  assert.equal(rankOf(100, 4), 5);
  assert.equal(rankOf(0, 3), 0);
});

test('rankReward: 順位の6段の境目', () => {
  const r = n => rankReward(EV, n);
  assert.deepEqual(r(1), { someday: 1, ssrTicket: 1, drops: 3, stones: 500 });
  assert.deepEqual(r(2), { someday: 1, ssrTicket: 1, drops: 2, stones: 400 });
  assert.deepEqual(r(3), { someday: 1, ssrTicket: 1, drops: 2, stones: 300 });
  assert.deepEqual(r(4), { someday: 1, ssrTicket: 0, drops: 1, stones: 200 });
  assert.deepEqual(r(5), r(4));
  assert.deepEqual(r(6), { someday: 1, ssrTicket: 0, drops: 0, stones: 150 });
  assert.deepEqual(r(10), r(6));
  assert.deepEqual(r(11), { someday: 1, ssrTicket: 0, drops: 0, stones: 100 });
  assert.deepEqual(r(999), r(11));
  assert.equal(r(0), null);
});

test('commonStatus: 倒したLvまで受け取れる。参加していなければ受け取れない', () => {
  const total = HP + 1;   // Lv1 を倒した
  assert.deepEqual(commonStatus(withDamage(0), EV, total).filter(c => c.done).length, 0);
  const st = commonStatus(withDamage(10), EV, total);
  assert.deepEqual(st.filter(c => c.done).map(c => c.lv), [1]);
  assert.equal(st[0].claimed, false);
});

test('claimCommon: 星片と雫が増え、二重には受け取れない', () => {
  let total = 0, lv = 0;
  while (lv < 5) { total += raidBoss(EV, total).full; lv++; }   // Lv5 まで倒した
  const s0 = withDamage(10);
  const s1 = claimCommon(s0, EV, total, 5);
  assert.equal(s1.stones, s0.stones + 300);
  assert.equal(s1.drops, s0.drops + 1);
  assert.deepEqual(evSave(s1, EV).commonClaimed, [5]);
  assert.equal(claimCommon(s1, EV, total, 5), s1);
  assert.equal(claimCommon(s0, EV, total, 6), s0);   // まだ倒していない
});

test('rankFinalAt: 開催の終わりの翌日0:00', () => {
  assert.equal(rankFinalAt(EV), jst(2027, 1, 18));
});

test('レイドの進み具合はセーブで整えられる', () => {
  const n = normalizeEvents({ dog1: { raidDamage: -5, pendingDamage: 1.5, commonClaimed: [1, 'x', 1], rankClaimed: 'yes', lastSent: 'a' } }).dog1;
  assert.deepEqual([n.raidDamage, n.pendingDamage, n.commonClaimed, n.rankClaimed, n.lastSent], [0, 1, [1], false, 0]);   // 小数は切り捨て
});

import { rankRows } from '../src/game/raid.js';
test('rankRows: 同じダメージは同じ順位、名前が空なら「名前なし」、自分の行に me', () => {
  const top = [{ uid: 'a', name: 'A', damage: 900 }, { uid: 'b', name: '', damage: 500 }, { uid: 'c', name: 'C', damage: 500 }, { uid: 'd', name: 'D', damage: 100 }];
  assert.deepEqual(rankRows(top, 'c'), [
    { uid: 'a', rank: 1, name: 'A', damage: 900, me: false },
    { uid: 'b', rank: 2, name: '名前なし', damage: 500, me: false },
    { uid: 'c', rank: 2, name: 'C', damage: 500, me: true },
    { uid: 'd', rank: 4, name: 'D', damage: 100, me: false },
  ]);
});

import { rankGift } from '../src/game/raid.js';
import { pendingGifts } from '../src/game/gifts.js';
test('rankGift: 確定前は何もしない。1位は表どおりの品物がBOXへ、二重に入らない。0位は印だけ', () => {
  const s0 = withDamage(100);
  const at = rankFinalAt(EV);
  assert.equal(rankGift(s0, EV, 1, at - 1), s0);
  const s1 = rankGift(s0, EV, 1, at);
  assert.deepEqual(s1.boxGifts, [{ id: 'rank-dog1', title: 'ランキングの報酬(1位)', items: { someday: 1, ssrTicket: 1, drops: 3, stones: 500 } }]);
  assert.equal(evSave(s1, EV).rankClaimed, true);
  assert.ok(pendingGifts(s1, at).some(g => g.id === 'rank-dog1'));
  assert.equal(rankGift(s1, EV, 1, at), s1);
  const z = rankGift(withDamage(0), EV, 0, at);
  assert.equal(evSave(z, EV).rankClaimed, true);
  assert.equal(z.boxGifts, undefined);
});

test('rankGift: サーバーで 0 位でも、送れていない自分のダメージが残っていれば受け取った印を付けない', () => {
  const at = rankFinalAt(EV);
  const p = withDamage(300, { pendingDamage: 300 });
  assert.equal(rankGift(p, EV, 0, at), p);
  const f = withDamage(300, { inflight: { seq: 1, delta: 300 } });
  assert.equal(rankGift(f, EV, 0, at), f);
  // 順位が付いていれば、残っていても受け取れる
  assert.equal(evSave(rankGift(p, EV, 5, at), EV).rankClaimed, true);
});

import { readFileSync } from 'node:fs';

test('best: 壊れた値を整え、0・記録なしを除き同点は同順位', () => {
  for (const raw of [-1, NaN, '500', undefined]) {
    const st = normalizeEvents({ dog1: { raidBest: raw, bestClaimed: 'yes' } }).dog1;
    assert.deepEqual([st.raidBest, st.bestClaimed], [0, false]);
  }
  assert.equal(normalizeEvents({ dog1: { raidBest: 42.9 } }).dog1.raidBest, 42);
  const top = [900, 900, 500, 0, undefined].map((best, uid) => ({ best, uid, damage: uid + 1 }));
  assert.deepEqual(rankRows(top, 2, 'best').map(r => [r.rank, r.damage, r.me]), [[1, 900, false], [1, 900, false], [3, 500, true]]);
});

test('最高の報酬は累計と別に確定後1回。未参加は印だけ', () => {
  for (const [rank, drops, stones] of [[1,2,300], [2,1,200], [3,1,200], [4,0,100], [10,0,100], [11,0,50]]) {
    assert.deepEqual(rankReward(EV, rank, 'best'), { drops, stones, someday: 0, ssrTicket: 0 });
  }
  const at = rankFinalAt(EV), s = withDamage(200);
  assert.equal(rankGift(s, EV, 2, at - 1, 'best'), s);
  const both = rankGift(rankGift(s, EV, 5, at), EV, 2, at, 'best');
  assert.deepEqual(both.boxGifts.map(g => g.id), ['rank-dog1', 'best-dog1']);
  assert.equal(both.boxGifts[1].title, '1回の最高の報酬(2位)');
  assert.equal(rankGift(both, EV, 2, at, 'best'), both);
  const zero = rankGift(s, EV, 0, at, 'best');
  assert.ok(evSave(zero, EV).bestClaimed && !evSave(zero, EV).rankClaimed);
  assert.equal(zero.boxGifts?.length || 0, 0);
});

test('Firestore の累計の作成・増分と best の上限は maxPerWrite', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const caps = [...rules.matchAll(/\.(?:damage|best) <= (\d+)/g)].map(m => Number(m[1]));
  assert.deepEqual(caps, Array(3).fill(EV.raid.maxPerWrite));
  assert.match(rules, /request\.resource\.data\.best >= resource\.data\.best/);
});

test('とどめの記録は本人が開催中に作成するだけ', () => {
  const rules = readFileSync('firestore.rules', 'utf8').split('match /raids/{ev}/kills/{lv} {')[1].split('}')[0];
  for (const clause of ['allow read: if signedIn();', 'allow create: if signedIn() && me() == request.resource.data.uid && raidOpen(ev)',
    "keys().hasOnly(['uid', 'name', 'at'])", 'str(request.resource.data.name, 12)', 'request.resource.data.at == request.time',
    'allow update, delete: if false;']) assert.ok(rules.includes(clause), clause);
  assert.equal(EV.raid.maxPerWrite, 52000);
});

test('ミッションの文: レイドは「ボス」と呼ぶ', async () => {
  const { missionStatus } = await import('../src/game/event.js');
  const texts = missionStatus(newSave(), EV).map(m => m.text);
  assert.ok(texts.includes('ボスに 1回 挑む'));
  assert.ok(!texts.some(t => t.includes('強敵')));
});
