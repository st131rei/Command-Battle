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

test('弱点はボスのLvごとに5種類を繰り返す', () => {
  assert.deepEqual([1, 2, 5, 6, 10].map(lv => raidOptions(EV, lv).weakness), ['会心', '毒', '単体攻撃', '会心', '単体攻撃']);
});

function depth(opts) {
  const state = createBattle([hero], raidFoes(EV, 5, 30000, () => 0), opts);
  const [a, boss, minion] = state.units;
  return { state, a, boss, minion, ctx: { state, events: [], rng: () => 0.5 } };
}

test('Lv5の倍率。子分、通常戦、強敵には付かない', () => {
  const opts = raidOptions(EV, 5);
  const { boss, minion } = depth(opts);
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
});

test('5種類の弱点(会心・毒・やけど・電気・単体攻撃)は該当するダメージだけ1.5倍。Lvと無防備とも乗算', () => {
  function damage(kind, weakness, lv = 1, exposed = false) {
    const { ctx, a, boss } = depth({ ...raidOptions(EV, lv), weakness });
    if (exposed) Object.assign(boss, { exposed: true, exposedTake: 1.5 });
    const dot = { 毒: 'poison', やけど: 'burn', 電気: 'shock' }[kind];
    if (dot) {
      boss.dots.push({ kind: dot, dmg: 100, turns: 1, from: a.id });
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
    assert.equal(damage(kind, kind === '会心' ? '毒' : '会心'), base);
  }
  assert.equal(damage('毒', 'やけど'), damage('毒', null));   // 別の種類の継続ダメージには付かない
  assert.equal(damage('毒', '毒', 5, true), 185); // タフネスで半減して184.5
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
