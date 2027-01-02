import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOUR } from '../src/data/tournament.js';
import {
  tourChars, teamProblem, tourFighter, makeGroups, tourPlan, standings, myNext, readyMatches, inGroups, usedChars,
  tourDone, finalRanks, rewardFor, claimReward,
} from '../src/game/tournament.js';
import { CHARACTERS } from '../src/data/characters.js';
import { statsOf } from '../src/game/growth.js';
import { autoOwn } from '../src/game/cpu.js';
import { newSave, normalize } from '../src/game/save.js';
import { makeRng } from '../src/battle/rng.js';

const uids = n => Array.from({ length: n }, (_, i) => 'u' + String(i).padStart(2, '0'));
const SSR = tourChars().filter(c => c.rank === 'SSR').map(c => c.id);
const SR = tourChars().filter(c => c.rank === 'SR').map(c => c.id);

// 試合の結果を作る(勝ったほうが倒した数 k、負けたほうは倒した数 j)
const win = (m, w, k = 3, j = 0, teams = {}) => ({
  winner: w, teams, kills: { [w]: k, [w === m.a ? m.b : m.a]: j }, hp: { [w]: 100, [w === m.a ? m.b : m.a]: 0 },
});

// 終わるまで遊ぶ。pick(m, rng) で勝者を決める。使ったキャラは使用済みでないものを先頭から選ぶ
function playAll(n, seed = 7, pickWinner = (m, rng) => (rng() < 0.5 ? m.a : m.b)) {
  const rng = makeRng(seed);
  const tour = { seed, groups: makeGroups(uids(n), seed) };
  const results = {};
  for (let guard = 0; guard < 1000; guard++) {
    const plan = tourPlan(tour, results);
    if (tourDone(tour, results)) return { tour, results, plan };
    const open = [...new Set(uids(n).flatMap(u => myNext(plan, u)))];
    assert.ok(open.length > 0, '進められる試合が無い');
    for (const m of open) {
      if (results[m.mid]) continue;
      const teams = {};
      for (const u of [m.a, m.b]) {
        const used = usedChars(tourPlan(tour, results), u);
        const ids = [...SSR.filter(id => !used.includes(id)).slice(0, 2), SR.filter(id => !used.includes(id))[0]];
        assert.equal(teamProblem(ids, used), '', `${u} のチームが組めない`);
        teams[u] = ids;
      }
      results[m.mid] = win(m, pickWinner(m, rng), 3, Math.floor(rng() * 3), teams);
    }
  }
  assert.fail('終わらない');
}

test('TOUR の値', () => {
  assert.deepEqual(TOUR, { min: 2, max: 16, rewardMin: 4, rewards: [{ stones: 500, drops: 3 }, { stones: 300, drops: 2 }, { stones: 200, drops: 1 }], rewardRest: { stones: 100 }, level: 50 });
});

test('tourChars: 隠しキャラ以外、SSR16・SR10', () => {
  const cs = tourChars();
  assert.equal(SSR.length, 16);
  assert.equal(SR.length, 10);
  assert.ok(cs.every(c => !CHARACTERS[c.id].hidden && CHARACTERS[c.id].rank === c.rank));
});

test('tourFighter: Lv50・覚醒0・おまかせ振り、深層・コスチュームなし', () => {
  const f = tourFighter('nakata-ssr');
  assert.deepEqual(f, { charId: 'nakata-ssr', stats: statsOf('nakata-ssr', autoOwn('nakata-ssr', 50, 0)), level: 50 });
  assert.equal(f.deep, undefined);
  assert.equal(f.costume, undefined);
});

test('teamProblem', () => {
  const ok = [SSR[0], SSR[1], SR[0]];
  assert.equal(teamProblem(ok), '');
  assert.equal(teamProblem(ok, []), '');
  assert.equal(teamProblem([SR[0], SSR[1], SSR[0]]), '');   // 並びは自由
  assert.notEqual(teamProblem([SSR[0], SSR[1]]), '');
  assert.notEqual(teamProblem([SSR[0], SSR[1], SR[0], SR[1]]), '');
  assert.notEqual(teamProblem('x'), '');
  assert.notEqual(teamProblem(null), '');
  assert.notEqual(teamProblem([SSR[0], SSR[0], SR[0]]), '');   // 重複
  assert.equal(teamProblem([SSR[0], SSR[1], SSR[2]]), '');   // SSR3 もよい(2027-01-03)
  assert.equal(teamProblem([SR[2], SR[1], SR[0]]), '');   // SR3 も
  assert.notEqual(teamProblem([SSR[0], SSR[1], 'p1-sr']), '');   // 隠しキャラ
  assert.notEqual(teamProblem([SSR[0], SSR[1], 'boss-w1']), '');
  assert.notEqual(teamProblem([SSR[0], SSR[1], 'nope']), '');
  assert.notEqual(teamProblem([SSR[0], SSR[1], '__proto__']), '');
  assert.notEqual(teamProblem([SSR[0], SSR[1], 3]), '');
  assert.notEqual(teamProblem(ok, [SSR[1]]), '');   // 使用済み
  assert.match(teamProblem(ok, [SSR[1]]), /使用済み/);
  assert.equal(teamProblem(ok, [SSR[2], SR[1]]), '');
  // 同じ人物の SR と SSR、別衣装版は別のキャラ
  const srOfSsr = SR.find(id => SSR.some(s => CHARACTERS[s].friend === CHARACTERS[id].friend));
  const ssrSame = SSR.find(s => CHARACTERS[s].friend === CHARACTERS[srOfSsr].friend);
  const others = SSR.filter(s => s !== ssrSame).slice(0, 2);
  assert.equal(teamProblem([...others, srOfSsr], [ssrSame]), '');
  assert.equal(teamProblem([ssrSame, others[0], SR.find(id => id !== srOfSsr)], [srOfSsr]), '');
});

test('makeGroups: 人数ごとの組の大きさ、種で決まる並べ替え', () => {
  const sizes = n => makeGroups(uids(n), 3).map(g => g.length);
  assert.deepEqual(sizes(2), [2]);
  assert.deepEqual(sizes(5), [5]);
  assert.deepEqual(sizes(6), [3, 3]);
  assert.deepEqual(sizes(7), [3, 4]);
  assert.deepEqual(sizes(8), [4, 4]);
  assert.deepEqual(sizes(9), [3, 3, 3]);
  assert.deepEqual(sizes(10), [3, 3, 4]);
  assert.deepEqual(sizes(16), [3, 3, 3, 3, 4]);
  for (const n of [2, 5, 9, 16]) assert.deepEqual(makeGroups(uids(n), 5).flat().sort(), uids(n));
  assert.deepEqual(makeGroups(uids(9), 5), makeGroups(uids(9), 5));
  assert.notDeepEqual(makeGroups(uids(9), 5), makeGroups(uids(9), 6));
  // 入力の並びに左右されない(全員の端末で同じになるように)
  assert.deepEqual(makeGroups([...uids(9)].reverse(), 5), makeGroups(uids(9), 5));
});

test('9人: 組分け・各組3試合・決勝と順位決定の組・全員4試合・1〜9位', () => {
  const tour = { seed: 11, groups: makeGroups(uids(9), 11) };
  let plan = tourPlan(tour, {});
  assert.equal(plan.length, 9);
  for (let g = 0; g < 3; g++) {
    const ms = plan.filter(m => m.stage === 'g' + g);
    assert.equal(ms.length, 3);
    const mem = tour.groups[g];
    for (const m of ms) {
      assert.ok(mem.includes(m.a) && mem.includes(m.b));
      assert.ok(mem.indexOf(m.a) < mem.indexOf(m.b));   // a は組の並びで先の人
      assert.equal(m.mid, `${m.stage}-${m.a}-${m.b}`);
      assert.equal(m.result, null);
      assert.equal(m.seed, 11);
    }
  }
  // 予選: a(組の先頭)が全部勝つ
  const results = {};
  for (const m of plan) results[m.mid] = win(m, m.a);
  plan = tourPlan(tour, results);
  const stages = [...new Set(plan.map(m => m.stage))];
  assert.deepEqual(stages, ['g0', 'g1', 'g2', 'f', 'p2', 'p3']);
  const rankIn = (g, k) => standings(tour.groups[g], plan.filter(m => m.stage === 'g' + g))[k].uid;
  for (const [stage, k] of [['f', 0], ['p2', 1], ['p3', 2]]) {
    const mem = new Set(plan.filter(m => m.stage === stage).flatMap(m => [m.a, m.b]));
    assert.deepEqual([...mem].sort(), [0, 1, 2].map(g => rankIn(g, k)).sort());
    assert.equal(plan.filter(m => m.stage === stage).length, 3);
  }
  assert.equal(tourDone(tour, results), false);
  assert.deepEqual(finalRanks(tour, results), []);
  for (const m of plan) if (!m.result) results[m.mid] = win(m, m.b);
  plan = tourPlan(tour, results);
  for (const u of uids(9)) assert.equal(plan.filter(m => m.a === u || m.b === u).length, 4, u);
  assert.equal(tourDone(tour, results), true);
  const ranks = finalRanks(tour, results);
  assert.equal(ranks.length, 9);
  assert.equal(new Set(ranks).size, 9);
  // 1〜3位は決勝、4〜6位は2位のリーグ
  const fMem = plan.filter(m => m.stage === 'f').flatMap(m => [m.a, m.b]);
  assert.ok(ranks.slice(0, 3).every(u => fMem.includes(u)));
  const p2 = plan.filter(m => m.stage === 'p2').flatMap(m => [m.a, m.b]);
  assert.ok(ranks.slice(3, 6).every(u => p2.includes(u)));
});

test('円の方式: 同じラウンドで同じ人は1試合まで、全組み合わせが1回ずつ', () => {
  for (const n of [2, 3, 4, 5]) {
    const tour = { seed: 1, groups: [uids(n)] };
    const plan = tourPlan(tour, {});
    assert.equal(plan.length, n * (n - 1) / 2);
    assert.equal(new Set(plan.map(m => m.mid)).size, plan.length);
    const byRound = {};
    for (const m of plan) {
      byRound[m.round] ??= [];
      assert.ok(!byRound[m.round].includes(m.a) && !byRound[m.round].includes(m.b));
      byRound[m.round].push(m.a, m.b);
    }
  }
});

test('3人全員1勝1敗: 倒した差 → HP → くじ の順', () => {
  const mem = ['x', 'y', 'z'];
  const m = (a, b, result) => ({ mid: `g0-${a}-${b}`, a, b, stage: 'g0', round: 0, result });
  // x は y に 3-0 勝ち、y は z に 3-2 勝ち、z は x に 3-1 勝ち → 差: x +3-3=... を計算
  const ms = [
    m('x', 'y', { winner: 'x', teams: {}, kills: { x: 3, y: 0 }, hp: { x: 200, y: 0 } }),
    m('y', 'z', { winner: 'y', teams: {}, kills: { y: 3, z: 2 }, hp: { y: 50, z: 0 } }),
    m('x', 'z', { winner: 'z', teams: {}, kills: { z: 3, x: 1 }, hp: { z: 30, x: 0 } }),
  ];
  const s = standings(mem, ms);
  // x: 倒3+1=4 倒され0+3=3 → +1、y: 倒0+3=3 倒され3+2=5 → -2、z: 倒2+3=5 倒され3+1=4 → +1
  assert.deepEqual(s.map(r => r.uid), ['x', 'z', 'y']);   // x と z は差+1、HP x200 > z30
  assert.deepEqual(s.find(r => r.uid === 'x'), { uid: 'x', wins: 1, diff: 1, hp: 200 });
  assert.deepEqual(s.find(r => r.uid === 'y'), { uid: 'y', wins: 1, diff: -2, hp: 50 });
  // 全部同じならくじ: 種と uid で決まり、何度呼んでも、並びを変えても同じ
  const same = [
    m('x', 'y', { winner: '', teams: {}, kills: { x: 1, y: 1 }, hp: { x: 0, y: 0 } }),
    m('y', 'z', { winner: '', teams: {}, kills: { y: 1, z: 1 }, hp: { y: 0, z: 0 } }),
    m('x', 'z', { winner: '', teams: {}, kills: { x: 1, z: 1 }, hp: { x: 0, z: 0 } }),
  ];
  const a = standings(mem, same, 5).map(r => r.uid);
  assert.deepEqual(standings(['z', 'x', 'y'], [...same].reverse(), 5).map(r => r.uid), a);
  // 種は tourPlan の試合にも入っていて、渡さなくても同じになる
  assert.deepEqual(standings(mem, same.map(x => ({ ...x, seed: 5 }))).map(r => r.uid), a);
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8].map(sd => standings(mem, same, sd).map(r => r.uid).join());
  assert.ok(new Set(seeds).size > 1);   // 種で変わる
  assert.ok(standings(mem, same, 5).every(r => r.wins === 0 && r.diff === 0));   // 引き分けは勝ち0
});

test('不戦勝: 勝者は倒した3・HP0、敗者は倒された3', () => {
  const ms = [{ mid: 'g0-x-y', a: 'x', b: 'y', stage: 'g0', round: 0, result: { forfeit: true, winner: 'y', teams: {}, kills: {}, hp: {} } }];
  const s = standings(['x', 'y'], ms);
  assert.deepEqual(s, [{ uid: 'y', wins: 1, diff: 3, hp: 0 }, { uid: 'x', wins: 0, diff: -3, hp: 0 }]);
  // kills・hp の項目が無い不戦勝でも止まらない
  const s2 = standings(['x', 'y'], [{ ...ms[0], result: { forfeit: true, winner: 'x' } }]);
  assert.deepEqual(s2.map(r => r.uid), ['x', 'y']);
  // 不戦勝はチームなし: 使用済みにならない
  assert.deepEqual(usedChars(ms, 'x'), []);
});

test('壊れた結果でも止まらない', () => {
  const tour = { seed: 2, groups: [['x', 'y', 'z']] };
  const plan0 = tourPlan(tour, {});
  const results = { [plan0[0].mid]: { winner: 'nobody', kills: 'a', hp: null, teams: 5 } };
  const plan = tourPlan(tour, results);
  const s = standings(['x', 'y', 'z'], plan);
  assert.equal(s.length, 3);
  assert.ok(s.every(r => Number.isFinite(r.wins) && Number.isFinite(r.diff) && Number.isFinite(r.hp)));
  assert.ok(s.every(r => r.wins === 0));
  assert.deepEqual(usedChars(plan, 'x'), []);
});

test('myNext: 自分と相手の前のラウンドが終わっていれば戦える、組をまたいで同時に進む', () => {
  const tour = { seed: 4, groups: makeGroups(uids(9), 4) };
  const plan = tourPlan(tour, {});
  const open = [...new Set(uids(9).flatMap(u => myNext(plan, u)))];
  assert.equal(open.length, 3);   // 3組それぞれの最初の試合
  assert.deepEqual(open.map(m => m.stage).sort(), ['g0', 'g1', 'g2']);
  for (const u of uids(9)) {
    for (const m of myNext(plan, u)) assert.ok(m.a === u || m.b === u);
  }
  // 終わった試合は出ない
  const results = { [open[0].mid]: win(open[0], open[0].a) };
  const p2 = tourPlan(tour, results);
  assert.ok(!myNext(p2, open[0].a).some(m => m.mid === open[0].mid));
  assert.ok(myNext(p2, open[0].a).length + myNext(p2, open[0].b).length >= 1);
});

test('usedChars: 出場した試合のチームを合わせる', () => {
  const plan = [
    { mid: 'g0-x-y', a: 'x', b: 'y', stage: 'g0', round: 0, result: { winner: 'x', teams: { x: ['a1', 'a2', 'a3'], y: ['b1', 'b2', 'b3'] }, kills: { x: 3, y: 0 }, hp: { x: 1, y: 0 } } },
    { mid: 'g0-x-z', a: 'x', b: 'z', stage: 'g0', round: 1, result: { winner: '', teams: { x: ['a4', 'a5', 'a6'], z: ['c1', 'c2', 'c3'] }, kills: { x: 1, z: 1 }, hp: { x: 0, z: 0 } } },
    { mid: 'g0-y-z', a: 'y', b: 'z', stage: 'g0', round: 2, result: null },
  ];
  assert.deepEqual(usedChars(plan, 'x').sort(), ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
  assert.deepEqual(usedChars(plan, 'y').sort(), ['b1', 'b2', 'b3']);
});

test('2〜16人: 全員が最後まで順位がつく', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) {
    for (const seed of [1, 2, 3]) {
      const { tour, results, plan } = playAll(n, seed);
      const ranks = finalRanks(tour, results);
      assert.equal(ranks.length, n, `${n}人`);
      assert.deepEqual([...ranks].sort(), uids(n), `${n}人`);
      assert.ok(plan.every(m => m.result), `${n}人`);
      // 決勝なしの人数(2〜5人)は予選がそのまま順位
      if (n <= 5) assert.ok(plan.every(m => m.stage === 'g0'));
    }
  }
});

test('引き分けばかり・不戦勝ばかりでも最後まで順位がつく', () => {
  for (const n of [4, 9, 10, 16]) {
    const tour = { seed: 9, groups: makeGroups(uids(n), 9) };
    const results = {};
    for (let i = 0; i < 50 && !tourDone(tour, results); i++) {
      for (const m of tourPlan(tour, results)) {
        if (!m.result) results[m.mid] = i % 2 ? { forfeit: true, winner: m.b } : { winner: '', teams: {}, kills: { [m.a]: 1, [m.b]: 1 }, hp: { [m.a]: 0, [m.b]: 0 } };
      }
    }
    assert.equal(tourDone(tour, results), true);
    assert.deepEqual([...finalRanks(tour, results)].sort(), uids(n));
  }
});

test('16人: 優勝までに使うキャラが足りる(一番多く戦う人でも)', () => {
  // 4人組の人が全部勝つと 予選3 + 決勝4 = 7試合。SSR14・SR7
  const { tour, plan } = playAll(16, 5, m => m.a);
  const most = Math.max(...uids(16).map(u => plan.filter(m => m.a === u || m.b === u).length));
  assert.equal(most, 7);
  assert.ok(2 * most <= SSR.length && most <= SR.length);
  assert.ok(tour.groups.length === 5);
});

test('rewardFor: 4人以上の大会だけ、1〜3位と4位以下', () => {
  assert.equal(rewardFor(1, 3), null);
  assert.equal(rewardFor(1, 2), null);
  assert.deepEqual(rewardFor(1, 4), { stones: 500, drops: 3 });
  assert.deepEqual(rewardFor(2, 9), { stones: 300, drops: 2 });
  assert.deepEqual(rewardFor(3, 9), { stones: 200, drops: 1 });
  assert.deepEqual(rewardFor(4, 9), { stones: 100, drops: 0 });
  assert.deepEqual(rewardFor(9, 9), { stones: 100, drops: 0 });
  assert.equal(rewardFor(10, 9), null);
  assert.equal(rewardFor(0, 9), null);
});

test('claimReward: 石と雫を足す、同じ大会コードは2回目もらえない', () => {
  const s0 = { ...newSave(), stones: 10, drops: 1 };
  const r1 = claimReward(s0, 'ABC123', 1, 9);
  assert.deepEqual(r1.reward, { stones: 500, drops: 3 });
  assert.equal(r1.save.stones, 510);
  assert.equal(r1.save.drops, 4);
  assert.deepEqual(r1.save.tourClaimed, ['ABC123']);
  const r2 = claimReward(r1.save, 'ABC123', 1, 9);
  assert.equal(r2.reward, null);
  assert.equal(r2.save, r1.save);
  const r3 = claimReward(r1.save, 'XYZ789', 5, 9);
  assert.deepEqual(r3.reward, { stones: 100, drops: 0 });
  assert.equal(r3.save.stones, 610);
  assert.equal(r3.save.drops, 4);
  assert.deepEqual(r3.save.tourClaimed, ['ABC123', 'XYZ789']);
  // 3人以下は報酬なし
  assert.equal(claimReward(s0, 'Q', 1, 3).reward, null);
  // tourClaimed の無い古いセーブでも受け取れる
  const old = { ...newSave() };
  delete old.tourClaimed;
  assert.deepEqual(claimReward(old, 'Q', 2, 4).reward, { stones: 300, drops: 2 });
});

test('セーブ: tourClaimed は newSave にあり、読み込みで整える', () => {
  assert.deepEqual(newSave().tourClaimed, []);
  assert.deepEqual(normalize({ v: 1 }).tourClaimed, []);
  assert.deepEqual(normalize({ v: 1, tourClaimed: ['A', 'A', 3, 'B'] }).tourClaimed, ['A', 'B']);
  assert.deepEqual(normalize({ v: 1, tourClaimed: 'x' }).tourClaimed, []);
});

test('tourFighter: 対戦の画面でも Lv50(level は見た目だけで、強さは stats のまま)', async () => {
  const { createBattle } = await import('../src/battle/state.js');
  const team = ['nakata-ssr', 'sugai-ssr', 'nakata-sr'].map(tourFighter);
  const st = createBattle(team, team);
  assert.ok(st.units.every(u => u.level === TOUR.level));
  assert.deepEqual(st.units[0].stats, tourFighter('nakata-ssr').stats);
});

test('readyMatches: 両方とも前のラウンドが終わった試合だけ。myNext はその中の自分の試合', () => {
  const uids = ['a', 'b', 'c', 'd'];
  const tour = { seed: 3, groups: [uids] };
  const plan = tourPlan(tour, {});
  const r0 = plan.filter(m => m.round === 0).map(m => m.mid).sort();
  assert.deepEqual(readyMatches(plan).map(m => m.mid).sort(), r0);
  for (const u of uids) assert.deepEqual(myNext(plan, u).map(m => m.mid), readyMatches(plan).filter(m => m.a === u || m.b === u).map(m => m.mid));
  const res = Object.fromEntries(plan.filter(m => m.round === 0).map(m => [m.mid, { winner: m.a }]));
  const next = readyMatches(tourPlan(tour, res));
  assert.deepEqual(next.map(m => m.round), [1, 1]);
});

test('inGroups: 組に入っている人だけ true', () => {
  const tour = { seed: 1, groups: [['a', 'b'], ['c', 'd', 'e']] };
  assert.equal(inGroups(tour, 'a'), true);
  assert.equal(inGroups(tour, 'e'), true);
  assert.equal(inGroups(tour, 'z'), false);
  assert.equal(inGroups({ seed: 1, groups: null }, 'a'), false);
});
