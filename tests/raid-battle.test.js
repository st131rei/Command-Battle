import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../src/battle/state.js';
import { applySkill, applyDamage, endOfTurn } from '../src/battle/effects.js';
import { EVENTS, jst } from '../src/data/events.js';
import { newSave, newOwned } from '../src/game/save.js';
import { evSave } from '../src/game/event.js';
import { raidOptions, raidFoes, settleSharedRaid } from '../src/game/raid.js';

const EV = { ...EVENTS.find(e => e.id === 'dog1'), start: jst(2027, 1, 10) };
const hero = { charId: 'p1-sr', stats: { hp: 5000, mp: 100, atk: 150, def: 100, spd: 100, foc: 50 } };
const hit = { kind: 'attack', target: 'enemy', power: 100 };

function setup(raid = true) {
  const foes = raidFoes(EV, 1, EV.raid.hp, () => 0);
  const state = createBattle([hero], foes, raid ? { raid: true, lastTurn: EV.maxTurns, exposedTake: EV.raid.exposedTake } : {});
  const [a, boss, m1, m2] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  const dmgTo = u => { const hp = u.hp; applySkill(ctx, a, hit, u.id); return hp - u.hp; };
  return { state, ctx, a, boss, m1, m2, dmgTo };
}

test('raidFoes: ボスが先頭で残りHP、子分は重ならない2匹', () => {
  for (const r of [0, 0.3, 0.6, 0.99]) {
    const f = raidFoes(EV, 2, 7345, () => r);
    assert.equal(f.length, 3);
    assert.equal(f[0].charId, EV.boss);
    assert.equal(f[0].hp, 7345);
    assert.equal(f[0].stats.hp, Math.round(EV.raid.hp * EV.raid.grow));
    assert.ok(EV.minions.includes(f[1].charId) && EV.minions.includes(f[2].charId));
    assert.notEqual(f[1].charId, f[2].charId);
  }
});

test('無防備: 子分を2匹倒すとボスの受けるダメージが1.5倍(継続ダメージも)', () => {
  const { ctx, a, boss, m1, m2, dmgTo } = setup();
  const before = dmgTo(boss);
  applyDamage(ctx, a, m1, 99999);
  assert.ok(!boss.exposed);
  assert.equal(dmgTo(boss), before);   // 1匹だけでは変わらない
  applyDamage(ctx, a, m2, 99999);
  assert.equal(boss.exposed, true);
  assert.deepEqual(ctx.events.filter(e => e.type === 'exposed'), [{ type: 'exposed', unit: boss.id }]);
  assert.ok(Math.abs(dmgTo(boss) - before * 1.5) <= 1);   // 丸めの差は1まで
  // 継続ダメージ
  const dot = { kind: 'poison', dot: 'poison', target: 'enemy', chance: 1, sure: true };
  applySkill(ctx, a, dot, boss.id);
  const hp = boss.hp;
  endOfTurn(ctx);
  const exposedDot = hp - boss.hp;
  const s2 = setup();
  applySkill(s2.ctx, s2.a, dot, s2.boss.id);
  const hp2 = s2.boss.hp;
  endOfTurn(s2.ctx);
  assert.ok(hp2 - s2.boss.hp > 0);
  assert.ok(Math.abs(exposedDot - (hp2 - s2.boss.hp) * 1.5) <= 1);
});

test('無防備: レイドでないバトルでは起きない', () => {
  const { ctx, a, boss, m1, m2 } = setup(false);
  applyDamage(ctx, a, m1, 99999);
  applyDamage(ctx, a, m2, 99999);
  assert.ok(!boss.exposed);
  assert.equal(ctx.events.some(e => e.type === 'exposed'), false);
});

const ids = ['p1-sr'];
test('settleSharedRaid: 子分だけ倒してボス無傷なら damage 0、挑戦回数も増えない', () => {
  const { state, ctx, a, m1, m2 } = setup();
  applyDamage(ctx, a, m1, 99999); applyDamage(ctx, a, m2, 99999);
  state.winner = 'B';
  const save = newSave();
  const r = settleSharedRaid(save, EV, state, EV.raid.hp, ids);
  assert.equal(r.damage, 0);
  assert.equal(r.killed, false);
  assert.equal(evSave(r.save, EV).attempts, 0);
});

test('settleSharedRaid: ボスへのダメージを raidDamage と pendingDamage に足す。倒したら startHp', () => {
  const s = setup();
  s.boss.hp -= 1000; s.state.winner = 'B';
  const r = settleSharedRaid(newSave(), EV, s.state, EV.raid.hp, ids);
  assert.equal(r.damage, 1000);
  const st = evSave(r.save, EV);
  assert.deepEqual([st.raidDamage, st.pendingDamage, st.attempts, st.damage], [1000, 1000, 1, 1000]);
  const k = setup();
  k.boss.hp = 0; k.boss.alive = false; k.state.winner = 'A';
  const r2 = settleSharedRaid(r.save, EV, k.state, 777, ids);
  assert.deepEqual([r2.damage, r2.killed], [777, true]);
  assert.equal(evSave(r2.save, EV).raidDamage, 1777);
  assert.equal(evSave(r2.save, EV).raidBest, 1000);
  assert.deepEqual(evSave(r2.save, EV).firstKills, []);
});

test('settleSharedRaid: まつむら〈ドッグトレーナー〉がいるとメダル +50%', () => {
  const s = setup();
  s.boss.hp -= 5000; s.state.winner = 'B';
  const save = { ...newSave(), roster: { ...newSave().roster, 'matsumura-ssr-dog': newOwned() } };
  const plain = settleSharedRaid(save, EV, s.state, EV.raid.hp, ids).medals;
  const boosted = settleSharedRaid(save, EV, s.state, EV.raid.hp, ['matsumura-ssr-dog']).medals;
  assert.equal(plain.total, 100);
  assert.equal(boosted.total, 150);
});

import { resolveTurn } from '../src/battle/turn.js';
test('レビュー: ボスを倒したら、子分が残っていてもその挑戦は勝ちで終わる', () => {
  const { state, ctx, a, boss } = setup();
  boss.hp = 1;
  const r = resolveTurn(state, { [a.id]: { skill: 0, target: boss.id } }, () => 0.5);
  assert.equal(r.state.winner, 'A');
});
test('レビュー: 回復でボスのHPが戻っても、与えたダメージは消えない', () => {
  const s = setup();
  applyDamage(s.ctx, s.a, s.boss, 1000);
  s.boss.hp += 1000;   // 回復で元に戻った
  s.state.winner = 'B';
  const r = settleSharedRaid(newSave(), EV, s.state, EV.raid.hp, ids);
  assert.equal(r.damage, 1000);
});

import { buildTimeline, iconsOf } from '../src/ui/timeline.js';

test('dog1: 連携よりためを優先し、次に全体攻撃を1コマで見せて2ターン息切れ', () => {
  const foes = raidFoes(EV, 1, EV.raid.hp, () => 0);
  let s = createBattle([hero, hero, hero], foes, { raid: true, lastTurn: EV.maxTurns, exposedTake: EV.raid.exposedTake });
  s.turn = 3;
  for (const u of s.units.slice(3)) u.gauge = 200;
  const boss = s.units[3].id;
  const commands = Object.fromEntries(s.units.slice(3).map(u => [u.id, { skill: 3 }]));
  for (const turn of [3, 4, 5, 6, 7, 8, 9, 10]) {
    const result = resolveTurn(s, commands, () => 0.5);
    const beats = buildTimeline(result.events, s, 'A');
    s = result.state;
    const b = s.units[3];
    if (turn % 3 === 0) {
      assert.equal(beats.filter(x => x.line?.text === 'ドン・バーナードが力をためている…!').length, 1);
      assert.ok(iconsOf(b).some(i => i.label === 'ため'));
      assert.ok(!result.events.some(e => e.actor === boss && e.type === 'action'));
      assert.ok(!b.mods.some(m => m.exhausted));
    } else if (turn % 3 === 2) {
      assert.equal(b.mods.find(m => m.exhausted).turns, 1);
    } else {
      assert.ok(!b.charging);
      const strike = beats.findIndex(x => x.line?.text.includes('ギガのしかかり'));
      assert.ok(strike >= 0);
      assert.equal(beats[strike + 1].patch.filter(p => 'hp' in p.set).length, 3);
      assert.equal(beats.filter(x => x.line?.text.includes('息切れ')).length, 1);
      assert.ok(b.mods.some(m => m.stat === 'def' && m.mult === 0.7 && m.turns === 2));
    }
  }
  assert.equal(s.winner, 'B');
});

test('通常戦・別の強敵・行動前に倒れたボスはためない', () => {
  for (const mode of ['normal', 'other', 'down']) {
    const { state, boss, a } = setup(mode !== 'normal');
    state.turn = 3;
    if (mode === 'other') boss.charId = 'boss-w1';
    if (mode === 'down') boss.hp = 1;
    const r = resolveTurn(state, { [a.id]: { skill: 0, target: boss.id } }, () => 0.5);
    assert.ok(!r.events.some(e => e.type === 'charge' || e.raidStrike));
  }
});

import { effectiveStat } from '../src/battle/damage.js';

const reactions = ctx => ctx.events.map(e => e.type).filter(t => ['flinch', 'stun', 'anger'].includes(t));

test('dog1: 閾値に達した順に全反応。キレは3回目も攻撃×1.69まで', () => {
  const { ctx, a, boss } = setup();
  const hitBoss = n => applyDamage(ctx, a, boss, n);
  hitBoss(299);
  assert.deepEqual(reactions(ctx), []);
  hitBoss(1);
  assert.deepEqual(reactions(ctx), ['flinch']);
  endOfTurn(ctx);
  assert.ok(boss.mods.some(m => m.stat === 'def' && m.mult === 0.7 && m.turns === 2));
  hitBoss(900);
  assert.deepEqual(reactions(ctx), ['flinch', 'stun', 'anger']);
  assert.equal(effectiveStat(boss, 'atk'), boss.stats.atk * 1.3);
  hitBoss(2400);
  assert.deepEqual(reactions(ctx), ['flinch', 'stun', 'anger', 'stun', 'anger', 'stun', 'anger']);
  assert.equal(boss.stuns, 3);
  assert.ok(Math.abs(effectiveStat(boss, 'atk') - boss.stats.atk * 1.69) < 1e-8);
  for (const label of ['キレ', '気絶']) assert.ok(iconsOf(boss).some(i => i.label === label));
});

test('dog1: ため中の気絶で4ターン目を休み、6ターン目にまたためる', () => {
  const { state, ctx, a, boss } = setup();
  state.turn = 4;
  boss.charging = true;
  applyDamage(ctx, a, boss, 700);
  assert.ok(!boss.charging);
  let s = state;
  for (const turn of [4, 5, 6]) {
    const r = resolveTurn(s, {}, ctx.rng);
    assert.ok(!r.events.some(e => e.raidStrike));
    assert.equal(r.events.some(e => e.type === 'charge'), turn === 6);
    const beats = buildTimeline(r.events, s, 'A');
    assert.equal(beats.some(b => b.line?.text === 'ドン・バーナードは気絶している!'), turn === 4);
    s = r.state;
  }
});

test('通常戦・別の強敵・撃破時は反応しない', () => {
  for (const mode of ['normal', 'other', 'down']) {
    const { ctx, a, boss } = setup(mode !== 'normal');
    if (mode === 'other') boss.charId = 'boss-w1';
    if (mode === 'down') boss.hp = 1200;
    applyDamage(ctx, a, boss, 1200);
    assert.deepEqual(reactions(ctx), []);
  }
});

test('日本時間の開始日から日替わり。5日で一巡', () => {
  const ev = { ...EV, start: EV.start + 3600000 };
  const at = ms => raidOptions(ev, 1, ms).weakness;
  assert.equal(at(EV.start + 86400000 - 1), '会心');
  assert.equal(at(EV.start + 86400000), '継続ダメージ');
  assert.equal(at(EV.start + 5 * 86400000), '会心');
});

function depth(opts) {
  const state = createBattle([hero], raidFoes(EV, 5, 30000, () => 0), opts);
  const [a, boss, minion] = state.units;
  return { state, a, boss, minion, ctx: { state, events: [], rng: () => 0.5 } };
}

test('Lv5の倍率と反応。子分、通常戦、強敵には付かない', () => {
  const opts = raidOptions(EV, 5, EV.start);
  const { a, boss, ctx, minion } = depth(opts);
  const base = depth({});
  assert.deepEqual(opts.raidStats, { atk: 1.16, def: 1.12, spd: 1.08, foc: 1.08 });
  for (const [key, rate] of Object.entries(opts.raidStats)) {
    assert.equal(boss.stats[key], base.boss.stats[key] * rate);
  }
  assert.deepEqual(minion.stats, base.minion.stats);
  assert.ok(Math.abs(boss.raidTake - 1.64) < 1e-12);
  assert.equal(minion.raidTake, undefined);
  for (const other of [{ ...opts, raid: false }, { raid: true }]) {
    const b = depth(other).boss;
    assert.deepEqual(b.stats, base.boss.stats);
    assert.equal(b.weakness, undefined);
    assert.equal(b.raidTake, undefined);
  }
  for (const [n, type] of [[492,'flinch'], [1148,'stun'], [1968,'anger'], [2952,'stun']]) {
    ctx.events.length = 0;
    applyDamage(ctx, a, boss, n - 1 - (boss.lost || 0));
    assert.ok(!ctx.events.some(e => e.type === type));
    applyDamage(ctx, a, boss, 1);
    assert.ok(ctx.events.some(e => e.type === type));
  }
});

test('5種類の弱点は該当するダメージだけ1.5倍。Lvと無防備とも乗算', () => {
  function damage(kind, weakness, lv = 1, exposed = false) {
    const { ctx, a, boss } = depth({ ...raidOptions(EV, lv, EV.start), weakness });
    if (exposed) Object.assign(boss, { exposed: true, exposedTake: 1.5 });
    if (kind === '継続ダメージ') {
      boss.dots.push({ kind: 'poison', dmg: 100, turns: 1, from: a.id });
      endOfTurn(ctx);
    } else {
      if (kind === '会心') ctx.rng = () => 0;
      applySkill(ctx, a, { ...hit, target: kind === '全体攻撃' ? 'enemyAll' : 'enemy' }, boss.id, { ult: kind === '必殺技' });
    }
    return boss.lost;
  }
  for (const kind of EV.raid.weaknesses) {
    const base = damage(kind, null);
    assert.ok(base > 0 && Math.abs(damage(kind, kind) - base * 1.5) <= 1, kind);
    assert.equal(damage(kind, kind === '会心' ? '必殺技' : '会心'), base);
  }
  assert.equal(damage('継続ダメージ', '継続ダメージ', 5, true), 185); // タフネスで半減して184.5
});

test('とどめは特効のあとにメダル300と星片50を加算', () => {
  const save = newSave(), { state, boss } = setup();
  const settle = () => settleSharedRaid(save, EV, state, 100, ['matsumura-ssr-dog']);
  boss.lost = 100;
  const plain = settle();
  boss.alive = false;
  const killed = settle();
  assert.equal(killed.medals.total - plain.medals.total, 300);
  assert.equal(killed.save.stones - plain.save.stones, 50);
});
