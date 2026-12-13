import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySkill, endOfTurn } from '../src/battle/effects.js';
import { getUnit } from '../src/battle/state.js';
import { resolveTurn } from '../src/battle/turn.js';
import { FRIENDSHIPS, CHARACTERS } from '../src/data/characters.js';
import { createBattle } from '../src/battle/state.js';
import { calcDamage } from '../src/battle/damage.js';
import { battle, spd, unit } from './helpers.js';

const ctxOf = (state, rng = () => 0.5) => ({ state, events: [], rng });
const heal = (ratio, target = 'ally', extra = {}) => ({ name: '回復', kind: 'heal', target, ratio, mp: 0, ...extra });

test('回復: 最大 HP × ratio、最大 HP を超えない', () => {
  const s = battle();
  const u = getUnit(s, 'A1');
  u.hp = 100;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), heal(0.25), 'A1');
  const max = u.stats.hp;
  assert.equal(u.hp, 100 + Math.round(max * 0.25));
  assert.deepEqual(ctx.events, [{ type: 'heal', unit: 'A1', amount: Math.round(max * 0.25), hp: u.hp }]);
  u.hp = max - 3;
  const ctx2 = ctxOf(s);
  applySkill(ctx2, getUnit(s, 'A0'), heal(0.5), 'A1');
  assert.equal(u.hp, max);
  assert.equal(ctx2.events[0].amount, 3);
});

test('回復: 倒れているキャラには効かない、満タンなら何も出ない', () => {
  const s = battle();
  const dead = getUnit(s, 'A1');
  dead.alive = false; dead.hp = 0;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), heal(0.5, 'allyAll'), null);
  assert.equal(dead.hp, 0);
  assert.deepEqual(ctx.events, []);   // 生きている2人は満タン
});

test('回復の cure で毒が治る', () => {
  const s = battle();
  const u = getUnit(s, 'A1');
  u.dots = [{ kind: 'poison', dmg: 10, turns: 2, from: 'B0' }, { kind: 'burn', dmg: 10, turns: 1, from: 'B0' }]; u.hp = 50;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), heal(0.1, 'ally', { cure: true }), 'A1');
  assert.deepEqual(u.dots, []);
  assert.ok(ctx.events.some(e => e.type === 'cure' && e.unit === 'A1'));
});

test('追加効果: 単体技は同じ相手、全体技は全員に順に効く', () => {
  const s = battle();
  const ctx = ctxOf(s);
  const skill = { name: 'x', kind: 'attack', target: 'enemy', power: 50, mp: 0,
    also: [{ name: 'y', kind: 'debuff', target: 'enemy', stat: 'def', mult: 0.8, turns: 2, chance: 1, mp: 0 }] };
  applySkill(ctx, getUnit(s, 'A0'), skill, 'B1');
  assert.deepEqual(ctx.events.filter(e => e.type === 'mod').map(e => e.unit), ['B1']);
  const ctx2 = ctxOf(s);
  applySkill(ctx2, getUnit(s, 'A0'), { name: 'z', kind: 'attack', target: 'enemyAll', power: 10, mp: 0,
    also: [{ name: 'w', kind: 'heal', target: 'self', ratio: 0.5, mp: 0 }] }, null);
  // 全体攻撃の追加効果「自分を回復」は1回だけ(対象は追加効果の target で決まる)
  assert.equal(ctx2.events.filter(e => e.type === 'damage').length, 3);
});

test('追加効果: 本体で相手が倒れたら、その相手への追加効果は飛ばす', () => {
  const s = battle();
  getUnit(s, 'B1').hp = 1;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), { name: 'x', kind: 'attack', target: 'enemy', power: 100, mp: 0,
    also: [{ name: 'p', kind: 'poison', target: 'enemy', chance: 1, mp: 0 }] }, 'B1');
  assert.equal(getUnit(s, 'B1').alive, false);
  assert.ok(!ctx.events.some(e => e.type === 'status'));
});

test('友情技の追加効果も働く', () => {
  const saved = FRIENDSHIPS[0].skill;
  FRIENDSHIPS[0].skill = { name: '友情回復', kind: 'attack', target: 'enemyAll', power: 50, mp: 0,
    also: [{ name: '回復', kind: 'heal', target: 'allyAll', ratio: 0.5, mp: 0 }] };
  try {
    const tank = [spd(30), spd(20), spd(10)].map(x => ({ ...x, stats: { ...x.stats, hp: 9999, def: 9999 } }));
    const s = battle([{ charId: 'p1-ssr', stats: { spd: 100 } }, spd(90), spd(80)], tank);
    for (const id of ['A0', 'A1']) getUnit(s, id).gauge = getUnit(s, id).gaugeMax;
    getUnit(s, 'A2').hp = 10;
    const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' } }, () => 0.5);
    assert.ok(events.some(e => e.type === 'friendship'));
    assert.ok(events.some(e => e.type === 'heal' && e.unit === 'A2'));
  } finally { FRIENDSHIPS[0].skill = saved; }
});

test('特性「再生」: ターン終了時に最大 HP の 4% 回復', () => {
  const s = battle();
  const u = getUnit(s, 'A0');
  u.trait = 'regen'; u.hp = 100;
  const ctx = ctxOf(s);
  endOfTurn(ctx);
  const amt = Math.round(u.stats.hp * 0.04);
  assert.equal(u.hp, 100 + amt);
  assert.ok(ctx.events.some(e => e.type === 'heal' && e.unit === 'A0' && e.amount === amt));
});

test('属性は無い: element が違ってもダメージは同じ', () => {
  const hi = () => 0.99;
  const a = unit();
  const d1 = calcDamage(a, unit({ element: 'wind' }), 100, hi).amount;
  const d2 = calcDamage(a, unit({ element: 'water' }), 100, hi).amount;
  assert.equal(d1, d2);
});

test('長期戦: 30ターンを過ぎるとダメージが1ターンごとに 10% ずつ増える', async () => {
  const { lateMultiplier } = await import('../src/battle/effects.js');
  assert.equal(lateMultiplier(1), 1);
  assert.equal(lateMultiplier(30), 1);
  assert.ok(Math.abs(lateMultiplier(31) - 1.1) < 1e-9);
  assert.ok(Math.abs(lateMultiplier(40) - 2.0) < 1e-9);
  const s = battle();
  const hi = () => 0.99;
  const d = turn => { const st = structuredClone(s); st.turn = turn; const ctx = ctxOf(st, hi);
    applySkill(ctx, getUnit(st, 'A0'), { name: 'x', kind: 'attack', target: 'enemy', power: 100, mp: 0 }, 'B0');
    return ctx.events.find(e => e.type === 'damage').amount; };
  assert.ok(d(40) > d(10) * 1.9, `${d(40)} vs ${d(10)}`);
});

test('再生持ちで硬いキャラどうしでも決着する(SSR なかた × 3 の鏡合わせ)', () => {
  const t = () => [0, 1, 2].map(() => ({ charId: 'nakata-ssr', stats: { ...CHARACTERS['nakata-ssr'].base } }));
  let s = createBattle(t(), t());
  for (const id of ['A1', 'A2', 'B1', 'B2']) { const u = getUnit(s, id); u.alive = false; u.hp = 0; }   // 1対1
  const all = { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' },
    B0: { skill: 0, target: 'A0' }, B1: { skill: 0, target: 'A0' }, B2: { skill: 0, target: 'A0' } };
  for (let i = 0; i < 100 && !s.winner; i++) s = resolveTurn(s, all, () => 0.5).state;   // 再生 26 > 技1 約20
  assert.ok(s.winner, 'winner');
});

test('追加効果: 身代わりが受けたら、単体の追加効果も身代わりに付く', () => {
  const s = battle();
  getUnit(s, 'B0').guarding = true;
  const ctx = ctxOf(s, () => 0.01);
  applySkill(ctx, getUnit(s, 'A0'), { name: 'x', kind: 'attack', target: 'enemy', power: 50, mp: 0,
    also: [{ name: 'y', kind: 'debuff', target: 'enemy', stat: 'spd', mult: 0.8, turns: 2, chance: 1, mp: 0 }] }, 'B1');
  assert.deepEqual(ctx.events.filter(e => e.type === 'mod').map(e => e.unit), ['B0']);
  assert.equal(ctx.events.filter(e => e.type === 'cover').length, 1);   // 追加効果で2回かばわない
});

test('長期戦: 31ターン目の最初に1回だけ late イベント、ログは「長期戦!」', async () => {
  const { formatEvent } = await import('../src/ui/log.js');
  const s = battle();
  s.turn = 30;
  const r30 = resolveTurn(s, {}, () => 0.5);
  assert.ok(!r30.events.some(e => e.type === 'late'));
  const r31 = resolveTurn(r30.state, {}, () => 0.5);
  assert.equal(r31.events[0].type, 'late');
  assert.equal(r31.events.filter(e => e.type === 'late').length, 1);
  const r32 = resolveTurn(r31.state, {}, () => 0.5);
  assert.ok(!r32.events.some(e => e.type === 'late'));
  assert.equal(formatEvent({ type: 'late' }, s, 'A').text, '長期戦! ここからダメージが毎ターン上がっていく');
});

test('再生: 特性の行は出さず、回復の行だけ', () => {
  const s = battle();
  const u = getUnit(s, 'A0');
  u.trait = 'regen'; u.hp = 100;
  const ctx = ctxOf(s);
  endOfTurn(ctx);
  assert.ok(!ctx.events.some(e => e.type === 'trait'));
  assert.ok(ctx.events.some(e => e.type === 'heal' && e.unit === 'A0'));
});
