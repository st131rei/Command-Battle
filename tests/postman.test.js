import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { validateData } from '../src/data/validate.js';
import { createBattle } from '../src/battle/state.js';
import { normalizeCommands } from '../src/battle/commands.js';
import { resolveTurn } from '../src/battle/turn.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';

const attack = { name: '攻撃', kind: 'attack', target: 'enemy', power: 200, mp: 0 };
const parcel = { name: '時間指定便', kind: 'parcel', target: 'enemy', mp: 15, powers: { 1: 150, 2: 200, 3: 300 } };
const refuse = { name: '受取拒否', kind: 'refuse', target: 'enemy', ratio: 0.3, mp: 15 };
const rng = () => 0.99;
const ofType = (ctx, type) => ctx.events.filter(e => e.type === type);

function setup(t) {
  // 威力200で100ダメージになるようにして、受取拒否などの期待値を固定する。
  const stats = { hp: 1000, mp: 100, atk: 250, def: 110, spd: 100, foc: 1 };
  const char = { id: 'test-post', hidden: true, friend: 'test', rank: 'SSR', base: stats, gaugeMax: 120,
    trait: 'redeliver', trait2: 'anchor', skills: [attack, parcel, refuse, attack] };
  CHARACTERS[char.id] = char;
  t.after(() => { delete CHARACTERS[char.id]; });
  const f = { charId: char.id, stats };
  const state = createBattle([f, f, f], [f, f]);
  const [a, b, c, x, y] = state.units;
  return { state, events: [], rng, a, b, c, x, y, char };
}

test('parcel: 2ターン後の終わりに届く', t => {
  const ctx = setup(t);
  applySkill(ctx, ctx.a, parcel, 'B0', { delay: 2 });
  assert.deepEqual(ctx.state.parcels, [{ from: 'A0', to: 'B0', power: 200, due: 3 }]);
  for (let i = 1; i <= 2; i++) {
    endOfTurn(ctx);
    assert.equal(ofType(ctx, 'deliver').length, 0);
    ctx.state.turn++;
  }
  endOfTurn(ctx);
  assert.deepEqual(ctx.events.filter(e => e.type !== 'mp').slice(0, 3).map(e => e.type), ['parcel', 'deliver', 'damage']);
  assert.deepEqual(ctx.state.parcels, []);
});

test('parcel: 届いた時点の攻撃で計算し、かばう・反撃・アンカーを通さない', t => {
  function damage(boost) {
    const ctx = setup(t);
    ctx.y.guarding = ctx.x.countering = true;
    applySkill(ctx, ctx.a, parcel, 'B0', { delay: 1, mult: 1.5 });
    if (boost) ctx.a.mods.push({ stat: 'atk', mult: 1.44, turns: 1 });
    ctx.state.turn++;
    endOfTurn(ctx);
    assert.equal(ofType(ctx, 'damage').length, 1);
    assert.ok(ctx.x.gauge > 0);
    return 1000 - ctx.x.hp;
  }
  assert.equal(damage(false), 75);
  assert.ok(Math.abs(damage(true) - 75 * 1.44) <= 1);
});

test('parcel: 宛先が倒れたら消える', t => {
  const ctx = setup(t);
  applySkill(ctx, ctx.a, parcel, 'B0');
  ctx.x.hp = 1;
  applySkill(ctx, ctx.b, attack, 'B0');
  assert.deepEqual(ctx.state.parcels, []);
  assert.equal(ofType(ctx, 'deliver').length, 0);
});

for (const dot of [false, true]) test('redeliver: ' + (dot ? '毒' : '攻撃') + 'で倒れたらその場で全部一度だけ届く', t => {
  const ctx = setup(t);
  for (const delay of [1, 3]) applySkill(ctx, ctx.a, parcel, 'B0', { delay });
  ctx.a.hp = 1;
  if (dot) {
    ctx.a.dots.push({ kind: 'poison', dmg: 10, turns: 1 });
    endOfTurn(ctx);
  } else applySkill(ctx, ctx.x, attack, 'A0');
  assert.equal(ofType(ctx, 'deliver').length, 2);
  assert.deepEqual(ctx.state.parcels, []);
  for (ctx.state.turn = 2; ctx.state.turn <= 4; ctx.state.turn++) endOfTurn(ctx);
  assert.equal(ofType(ctx, 'deliver').length, 2);
});

test('normalizeCommands: 時間指定便だけ delay を補正して行動に渡す', t => {
  const { state } = setup(t);
  for (const delay of [undefined, 0, 4, '2', '3', 1, 3]) {
    const commands = { A0: { skill: 1, target: 'B0', delay }, A1: { skill: 0, delay } };
    const norm = normalizeCommands(state, commands, rng);
    assert.equal(norm.A0.delay, [1, 3].includes(delay) ? delay : 2);
    assert.ok(!('delay' in norm.A1));
    assert.equal(resolveTurn(state, commands, rng).state.parcels[0].due, 1 + norm.A0.delay);
  }
});

test('parcel: 3通りの正の威力が必要', t => {
  const { char } = setup(t);
  assert.deepEqual(validateData({ [char.id]: char }), []);
  char.skills[1] = { ...parcel, powers: { 1: 150, 2: 0 } };
  assert.ok(validateData({ [char.id]: char }).length);
});

for (const anchor of [false, true]) test('refuse: 100と60の30%を返す、アンカー ' + anchor, t => {
  const ctx = setup(t);
  applySkill(ctx, ctx.x, attack, 'A0');
  applySkill(ctx, ctx.y, { ...attack, power: 120 }, 'A0');
  assert.equal(ctx.a.hp, 840);
  ctx.rng = () => assert.fail('乱数を使わない');
  ctx.state.turn = 15;
  ctx.x.trait = 'blessing';
  ctx.x.deep.dmgDown = 0.2;
  applySkill(ctx, ctx.a, refuse, 'B0', anchor ? { mult: 1.5 } : {});
  assert.equal(ofType(ctx, 'refuse')[0].amount, anchor ? 72 : 48);
  assert.equal(ctx.x.hp, anchor ? 928 : 952);
});

test('refuse: 毒と前ターンの攻撃を数えない', t => {
  const ctx = setup(t);
  applySkill(ctx, ctx.x, attack, 'A0');
  ctx.a.dots.push({ kind: 'poison', dmg: 10, turns: 1 });
  endOfTurn(ctx);
  assert.equal(ctx.a.takenThisTurn, 100);
  ctx.a.stats.spd = 500;
  const result = resolveTurn(ctx.state, { A0: { skill: 2, target: 'B0' } }, rng);
  assert.equal(ofType(result, 'noEffect')[0].actor, 'A0');
});

test('refuse: 弱体・回復無効・食撃を移し、毒無効なら毒は消す', t => {
  const ctx = setup(t);
  const { a, x } = ctx;
  const buff = { stat: 'atk', mult: 1.2, turns: 1 };
  const down = { stat: 'spd', mult: 0.7, turns: 2 };
  a.mods = [buff, down];
  a.healBlock = 2;
  a.dots = ['poison', 'devour'].map(kind => ({ kind, dmg: 30, turns: 3, from: x.id }));
  x.trait = 'poisonImmune';
  applySkill(ctx, a, refuse, x.id);
  assert.deepEqual(a.mods, [buff]);
  assert.deepEqual(a.dots, []);
  assert.equal(a.healBlock, 0);
  assert.deepEqual(x.mods, [down]);
  assert.equal(x.healBlock, 2);
  assert.deepEqual(x.dots, [{ kind: 'devour', dmg: 30, turns: 3, from: a.id }]);
  assert.equal(ofType(ctx, 'damage').length, 0);
});

test('refuse: 何もなければ効果なし', t => {
  const ctx = setup(t);
  applySkill(ctx, ctx.a, refuse, 'B0');
  assert.deepEqual(ctx.events, [{ type: 'noEffect', actor: 'A0' }]);
});

test('refuse: かばった相手から反撃を受ける', t => {
  const ctx = setup(t);
  ctx.y.guarding = ctx.y.countering = true;
  ctx.a.takenThisTurn = 100;
  applySkill(ctx, ctx.a, refuse, 'B0');
  assert.deepEqual(ctx.events.map(e => e.type).filter(k => k !== 'gauge'), ['cover', 'refuse', 'damage', 'counter', 'damage']);
  assert.equal(ctx.y.hp, 970);
});

const lottery = { name: '年賀くじ', kind: 'lottery', target: 'allyAll', mp: 0, odds: [0.1, 0.3, 0.6] };
const special = { ...attack, name: '年賀状、全員分!', power: 160, target: 'enemyAll', also: [lottery],
  combo: { text: 'お年玉', also: [{ ...lottery, odds: [0.1, 0.9, 0] }] } };

test('lottery: 生存者ごとに乱数1つで決まり、各賞の効果が続く', t => {
  const ctx = setup(t);
  const rolls = [0.05, 0.2, 0.5];
  ctx.rng = () => rolls.shift();
  ctx.c.hp = 500;
  applySkill(ctx, ctx.a, lottery);
  assert.deepEqual(rolls, []);
  assert.deepEqual(ctx.events.map(e => e.type), ['lottery', 'gauge', 'lottery', 'mod', 'lottery', 'heal']);
  assert.deepEqual(ofType(ctx, 'lottery').map(e => e.prize), [1, 2, 3]);
  assert.equal(ctx.a.gauge, 120);
  assert.deepEqual(ctx.b.mods, [{ stat: 'atk', mult: 1.3, turns: 2 }]);
  assert.equal(ctx.c.hp, 650);
});

test('lottery: 連携では3等なし、生きている味方だけが1回ずつ引く', t => {
  const { state, char, a, b, c } = setup(t);
  char.skills[3] = special;
  a.gauge = b.gauge = 120;
  c.hp = 0;
  c.alive = false;
  const result = resolveTurn(state, { A0: { skill: 3 }, A1: { skill: 3 } }, rng);
  assert.deepEqual(ofType(result, 'lottery').map(e => [e.unit, e.prize]), [
    ['A0', 2], ['A1', 2], ['A0', 2], ['A1', 2],
  ]);
});

test('lottery: 2等は同じターンの次の攻撃に乗る', t => {
  const ctx = setup(t);
  ctx.rng = () => 0.2;
  applySkill(ctx, ctx.a, lottery);
  ctx.rng = rng;
  applySkill(ctx, ctx.b, attack, 'B0');
  assert.equal(ctx.x.hp, 870);
});

test('年賀くじの確率と受取拒否の割合を検証する', t => {
  const { char } = setup(t);
  char.skills[3] = special;
  const errors = () => validateData({ [char.id]: char });
  assert.deepEqual(errors(), []);
  char.skills[2] = { ...refuse, ratio: 1.1 };
  char.skills[3] = { ...lottery, odds: [0.1, 0.9, 0.1] };
  assert.equal(errors().length, 2);
});

test('再配達の途中で宛先が倒れたら同じ宛先の残りだけ消える', t => {
  const ctx = setup(t);
  for (const target of ['B0', 'B0', 'B1']) applySkill(ctx, ctx.a, parcel, target, { delay: 3 });
  applySkill(ctx, ctx.x, parcel, 'A1', { delay: 2 });
  ctx.a.hp = ctx.x.hp = 1;
  applySkill(ctx, ctx.y, attack, 'A0');
  assert.deepEqual(ofType(ctx, 'deliver').map(e => e.target), ['B0', 'A1', 'B1']);
  assert.deepEqual(ctx.state.parcels, []);
});

import { displayName, regularIds } from '../src/data/characters.js';
import { pickupOrder } from '../src/game/gacha.js';
import { describeSkill } from '../src/ui/describe.js';

test('郵便屋さんは限定で、恒常ガチャとCPUの候補から外れる', () => {
  const c = CHARACTERS['ogata-ssr-post'];
  assert.equal(c.limited, 'post');
  assert.equal(displayName(c), 'おがた〈郵便屋さん〉');
  assert.deepEqual(validateData(CHARACTERS), []);
  assert.ok(!pickupOrder().includes(c.id) && !regularIds().includes(c.id));
  assert.match(describeSkill(c.skills[1]), /200.*280.*400/);
  assert.match(describeSkill(c.skills[2]), /50%/);
});
