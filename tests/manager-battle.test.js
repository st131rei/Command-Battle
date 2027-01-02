import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../src/battle/state.js';
import { resolveTurn } from '../src/battle/turn.js';
import { damageTaken } from '../src/battle/damage.js';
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

test('おくやまは相性のある味方だけ防御と初期ゲージを増やす', () => {
  const [a, b, enemy] = battle('okuyama').units;
  const plain = battle().units;   // やまぐちの予習済みに加算する
  assert.equal(a.stats.def, 90 * 1.1);
  assert.equal(a.gauge, plain[0].gauge + 20);
  for (const u of [b, enemy]) {
    assert.equal(u.stats.def, 90);
    assert.equal(u.gauge, plain.find(v => v.id === u.id).gauge);
  }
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

test('かまたの毒は実効攻撃が最大の味方から付与し、相性で1.3倍', () => {
  function poison(index) {
    const state = battle('kamata');
    state.units[index].mods.push({ stat: 'atk', mult: 1.5, turns: 2 });
    const { events } = turn(state);
    const dot = events.find(e => e.type === 'status' && e.status === 'poison').dots[0];
    assert.equal(dot.from, 'A' + index);
    return dot.dmg;
  }
  assert.ok(Math.abs(poison(0) - poison(1) * 1.3) <= 1);
});

test('ふかせは最大HPと現在HPを増やし、保健室で毒も治す', () => {
  const state = battle('fukase');
  for (const u of state.units.slice(0, 2)) {
    assert.equal(u.stats.hp, 10500);
    assert.equal(u.hp, 10500);
    u.hp = 5000;
    u.dots.push({ kind: 'poison', dmg: 10, turns: 2, from: 'B0' });
  }
  const { events } = turn(state);
  for (const unit of ['A0', 'A1']) {
    assert.ok(events.some(e => e.type === 'cure' && e.unit === unit));
    assert.equal(events.find(e => e.type === 'heal' && e.unit === unit).amount,
      Math.round(10500 * 0.10 * BALANCE.healScale));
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

test('はぎわらは始まりの MP も同じ割合で増やす', () => {
  const plain = battle().units[0], h = battle('hagiwara').units[0];   // やまぐちは相性あり
  assert.equal(h.stats.mp, Math.round(plain.stats.mp * 1.3));
  assert.equal(h.mp, Math.floor(plain.mp * 1.3));
});
