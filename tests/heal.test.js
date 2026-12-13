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

test('サドンデス: 10ターン目から1.5倍、15ターン目から2倍、20ターン目は2.5倍', async () => {
  const { lateMultiplier } = await import('../src/battle/effects.js');
  assert.deepEqual([1, 9, 10, 14, 15, 19, 20].map(lateMultiplier), [1, 1, 1.5, 1.5, 2, 2, 2.5]);
  const s = battle();
  const hi = () => 0.99;
  const d = turn => { const st = structuredClone(s); st.turn = turn; const ctx = ctxOf(st, hi);
    applySkill(ctx, getUnit(st, 'A0'), { name: 'x', kind: 'attack', target: 'enemy', power: 100, mp: 0 }, 'B0');
    return ctx.events.find(e => e.type === 'damage').amount; };
  assert.ok(d(15) > d(9) * 1.9, `${d(15)} vs ${d(9)}`);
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

test('サドンデスの知らせ: 10・15・20ターン目の最初に1回ずつ。ログの文', async () => {
  const { formatEvent } = await import('../src/ui/log.js');
  const s = battle();
  s.turn = 9;
  const r9 = resolveTurn(s, {}, () => 0.5);
  assert.ok(!r9.events.some(e => e.type === 'late'));
  const r10 = resolveTurn(r9.state, {}, () => 0.5);
  assert.deepEqual(r10.events[0], { type: 'late', mult: 1.5, first: true });
  const r11 = resolveTurn(r10.state, {}, () => 0.5);
  assert.ok(!r11.events.some(e => e.type === 'late'));
  const s15 = structuredClone(s); s15.turn = 15;
  assert.deepEqual(resolveTurn(s15, {}, () => 0.5).events[0], { type: 'late', mult: 2 });
  assert.equal(formatEvent({ type: 'late', mult: 1.5, first: true }, s, 'A').text, 'サドンデス！ダメージ量が1.5倍になる！');
  assert.equal(formatEvent({ type: 'late', mult: 2 }, s, 'A').text, 'ダメージ量が2倍になる！');
  assert.equal(formatEvent({ type: 'late', mult: 2.5, last: true }, s, 'A').text, '最終ターン！ダメージ量が2.5倍になる！');
});

test('20ターンで決着しなければ判定: 倒した数 → 残りの体力の合計 → 引き分け', async () => {
  const { formatEvent } = await import('../src/ui/log.js');
  const { judge } = await import('../src/battle/turn.js');
  const full = edit => { const s = battle(); for (const u of s.units) u.hp = u.stats.hp; edit(s); return s; };
  const kill = (s, id) => { const u = getUnit(s, id); u.alive = false; u.hp = 0; };
  // 倒した数: A が B を1人倒している(体力は A の方が少なくても A の勝ち)
  let j = judge(full(s => { kill(s, 'B2'); getUnit(s, 'A0').hp = 1; }));
  assert.deepEqual(j, { by: 'down', winner: 'A', a: 1, b: 0 });
  assert.equal(formatEvent({ type: 'judge', ...j }, battle(), 'A').text, '20ターン終了！倒した数で判定(自分 1 対 相手 0)');
  assert.equal(formatEvent({ type: 'judge', ...j }, battle(), 'B').text, '20ターン終了！倒した数で判定(自分 0 対 相手 1)');
  // 倒した数が同じ → 残りの体力の合計
  j = judge(full(s => { getUnit(s, 'A0').hp = 10; }));
  assert.equal(j.by, 'hp'); assert.equal(j.winner, 'B'); assert.ok(j.b > j.a);
  assert.match(formatEvent({ type: 'judge', ...j }, battle(), 'A').text, /^20ターン終了！倒した数が同じなので、残りの体力の合計で判定\(自分 \d+ 対 相手 \d+\)$/);
  // まったく同じ → 引き分け
  j = judge(full(s => { for (const u of s.units) u.hp = 100; }));
  assert.equal(j.by, 'draw'); assert.equal(j.winner, 'draw');
  // 20ターン目の終わりに判定して決着、19ターン目ではしない
  const s19 = battle(); s19.turn = 19;
  assert.ok(!resolveTurn(s19, {}, () => 0.5).state.winner);
  const s20 = battle(); s20.turn = 20;
  const r = resolveTurn(s20, {}, () => 0.5);
  assert.ok(r.state.winner);
  if (r.events.some(e => e.type === 'judge')) assert.deepEqual(r.events.slice(-2).map(e => e.type), ['judge', 'end']);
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
