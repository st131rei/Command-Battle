import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../src/battle/state.js';
import { resolveTurn } from '../src/battle/turn.js';
import { endOfTurn, applySkill } from '../src/battle/effects.js';
import { calcDamage, damageTaken } from '../src/battle/damage.js';
import { BALANCE } from '../src/data/balance.js';

const fighter = charId => ({ charId, stats: { hp: 10000, mp: 100, atk: 100, def: 90, spd: 80, foc: 50 } });
const team = ['yamaguchi-sr', 'kinpara-sr'].map(fighter);
const battle = (A, B) => createBattle(team, team, { managers: { A, B } });
const turn = (state, commands = { MA: {} }) => resolveTurn(state, commands, () => 0.6);

test('監督なし・不明なidは従来と同じ状態と乱数消費', () => {
  const plain = createBattle(team, team);
  assert.ok(!('managers' in plain));
  const unknown = battle('constructor', 'unknown');
  assert.deepEqual(unknown, plain);
  const run = (state, commands) => {
    let calls = 0;
    const result = resolveTurn(state, commands, () => (++calls % 10) / 10);
    return { calls, result };
  };
  assert.deepEqual(run(unknown, { MA: {}, MB: {} }), run(plain, {}));
});

const finish = state => endOfTurn({ state, events: [], rng: () => 0.6 });

test('おくやまは相性キャラだけ初期MP最大・毎ターン+8', () => {
  const state = battle('okuyama'), plain = battle();
  for (const [i, u] of state.units.entries()) {
    assert.equal(u.mp, i ? plain.units[i].mp : u.stats.mp);
    assert.equal(u.gauge, plain.units[i].gauge);
    assert.equal(u.stats.def, 90);
    u.mp = plain.units[i].mp = 0;
  }
  finish(state);
  finish(plain);
  state.units.forEach((u, i) => assert.equal(u.mp, plain.units[i].mp + (i ? 0 : 8)));
});

test('かまたの激怒はまつむらの限定版にも効く', () => {
  const enemies = ['matsumura-ssr', 'matsumura-ssr-dog'].map(fighter);
  const { units } = createBattle(team, enemies, { managers: { A: 'kamata' } });
  for (const u of units.slice(2)) {
    assert.equal(u.managerTake, 1.2);
    assert.equal(damageTaken(u), 1.2);
  }
});

test('監督のいない側の指示と3回目は無視する', () => {
  let state = battle('okuyama');
  for (const left of [1, 0, 0]) {
    const canUse = state.managers.A.left > 0;
    const result = turn(state, { MA: {}, MB: {} });
    const event = { type: 'manager', side: 'A', id: 'okuyama', skill: 'いとをかし' };
    if (canUse) assert.deepEqual(result.events[0], event);
    assert.deepEqual(result.events.filter(e => e.type === 'manager'), canUse ? [event] : []);
    state = result.state;
    assert.equal(state.managers.A.left, left);
  }
});

test('両側の監督はA→B。ふじさきは倒れた敵を選び直す', () => {
  const state = battle('fujisaki', 'hozumi');
  state.units[2].alive = false;
  const { events } = turn(state, { MB: {}, MA: { target: 'B0' } });
  assert.deepEqual(events.filter(e => e.type === 'manager').map(e => e.side), ['A', 'B']);
  assert.deepEqual(events[1], { type: 'mod', unit: 'B1', stat: 'def', mult: 0.7, turns: 2 });
});

test('全滅時は対象も使用者もいないので回数を消費しない', () => {
  const state = battle('fujisaki', 'hozumi');
  for (const u of state.units.slice(2)) u.alive = false;
  const result = turn(state, { MA: {}, MB: {} });
  assert.ok(!result.events.some(e => e.type === 'manager'));
  assert.deepEqual(result.state.managers, state.managers);
});

test('抜き打ち実験の毒は外れることもある', () => {
  const { events } = resolveTurn(battle('kamata'), { MA: {} }, () => 0.99);
  assert.ok(!events.some(e => e.type === 'status' && e.status === 'poison'));
});

test('かまたの毒は実効攻撃が最大の味方から付与し、相性で1.25倍', () => {
  function poison(index) {
    const state = battle('kamata');
    state.units[index].mods.push({ stat: 'atk', mult: 1.5, turns: 2 });
    const { events } = resolveTurn(state, { MA: {} }, () => 0.01);
    const dot = events.find(e => e.type === 'status' && e.status === 'poison').dots[0];
    assert.equal(dot.from, 'A' + index);
    return dot.dmg;
  }
  assert.ok(Math.abs(poison(0) - poison(1) * 1.25) <= 1);
});

test('ふかせの保健室は回復だけで、毒は治さない', () => {
  const state = battle('fukase');
  for (const u of state.units.slice(0, 2)) {
    assert.equal(u.stats.hp, 10000);
    assert.equal(u.hp, 10000);
    u.hp = 5000;
    u.dots.push({ kind: 'poison', dmg: 10, turns: 2, from: 'B0' });
  }
  const { events } = turn(state);
  for (const unit of ['A0', 'A1']) {
    assert.ok(!events.some(e => e.type === 'cure' && e.unit === unit));
    assert.equal(events.find(e => e.type === 'heal' && e.unit === unit).amount,
      Math.round(10000 * 0.10 * BALANCE.healScale));
  }
});

test('はぎわらは敵全体の強化を解除して速さを下げる', () => {
  const state = battle('hagiwara');
  for (const u of state.units.slice(2)) u.mods.push({ stat: 'atk', mult: 1.5, turns: 2 });
  const { events } = turn(state);
  for (const unit of ['B0', 'B1']) {
    const mods = events.find(e => e.type === 'dispel' && e.unit === unit).mods;
    assert.deepEqual(mods.map(m => [m.stat, m.mult]), [['spd', 0.8]]);
  }
});

test('おくやまのゲージ +30 は、そのターンの必殺技の選択には効かない', () => {
  const s = battle('okuyama');
  const a = s.units[0];
  a.gauge = a.gaugeMax - 10;   // 10 足りない
  const { events } = resolveTurn(s, { MA: {}, A0: { skill: 3, target: 'B0' } }, () => 0.6);
  assert.equal(events[0].type, 'manager');
  const act = events.find(e => e.type === 'action' && e.actor === 'A0');
  assert.equal(act.skillIndex, 0);   // 足りない必殺技は技1に置き換わる
});

test('ふじさきは相性キャラの速さと集中を上げる', () => {
  const [a, b] = battle('fujisaki').units;
  assert.deepEqual([a.stats.spd, a.stats.foc], [80, 50]);
  assert.deepEqual([b.stats.spd, b.stats.foc], [80 * 1.15, 50 * 1.25]);
});

test('はぎわらは攻撃ダメージだけ増やす', () => {
  const [a, b, enemy] = battle('hagiwara').units;
  const hit = u => calcDamage(u, enemy, 1000, () => 0.9).amount;
  assert.deepEqual(a.stats, enemy.stats);
  assert.equal(a.dotMult, undefined);
  assert.ok(Math.abs(hit(a) - hit(b) * 1.15) <= 1);
});

test('ほづみは激怒と乗算し継続ダメージも減らす', () => {
  const state = createBattle(team, [fighter('matsumura-ssr')], { managers: { A: 'kamata', B: 'hozumi' } });
  const u = state.units[2];
  assert.equal(damageTaken(u), 1.2 * 0.85);
  u.dots.push({ kind: 'poison', dmg: 100, turns: 1, from: 'A0' });
  finish(state);
  assert.equal(u.hp, 10000 - 102);
});

test('ふかせは全員を1%回復し、回復無効中は除く', () => {
  const state = battle('fukase');
  for (const u of state.units) u.hp = 5000;
  state.units[0].healBlock = 1;
  finish(state);
  assert.deepEqual(state.units.map(u => u.hp), [5000, 5100, 5000, 5000]);
  finish(state);
  assert.equal(state.units[0].hp, 5100);
});

test('抜き打ち実験の40%は集中の差で変わらない', () => {
  const state = battle('kamata');
  for (const u of state.units) u.stats.foc = u.side === 'A' ? 300 : 0;
  const { events } = resolveTurn(state, { MA: {} }, () => 0.5);
  assert.ok(!events.some(e => e.type === 'status' && e.status === 'poison'));
});

test('ほづみの被ダメ減は受取拒否のはね返しにも効く', () => {
  const hit = managers => {
    const state = createBattle([fighter('nakata-sr')], [fighter('ogata-sr')], { managers });
    const [a, b] = state.units;
    b.takenThisTurn = 1000;
    const events = [];
    applySkill({ state, events, rng: () => 0.99 }, b, { name: '受取拒否', kind: 'refuse', target: 'enemy', ratio: 0.5 }, a.id);
    return events.find(e => e.type === 'refuse').amount;
  };
  assert.equal(hit({}), 500);
  assert.equal(hit({ A: 'hozumi' }), 425);
});
