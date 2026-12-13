import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { statusChance } from '../src/battle/effects.js';
import { getUnit } from '../src/battle/state.js';
import { makeRng } from '../src/battle/rng.js';
import { battle, spd } from './helpers.js';

const slow = [spd(30), spd(20), spd(10)];
const kill = (s, ...ids) => ids.forEach(id => { const u = getUnit(s, id); u.alive = false; u.hp = 0; });
const allCmds = { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' },
  B0: { skill: 0, target: 'A2' }, B1: { skill: 0, target: 'A2' }, B2: { skill: 0, target: 'A2' } };
const dmgOf = (events, actor, target) => events.find(e => e.type === 'damage' && e.actor === actor && e.target === target).amount;

test('攻撃バフでダメージが増える', () => {
  const plain = battle([spd(100), spd(90), spd(80)], slow);
  const buffed = structuredClone(plain);
  getUnit(buffed, 'A1').mods.push({ stat: 'atk', mult: 1.5, turns: 1 });
  const d1 = dmgOf(resolveTurn(plain, allCmds, makeRng(5)).events, 'A1', 'B0');
  const d2 = dmgOf(resolveTurn(buffed, allCmds, makeRng(5)).events, 'A1', 'B0');
  assert.ok(d2 > d1, `${d2} > ${d1}`);
});

test('バフは指定ターンで切れる', () => {
  const s = battle([{ charId: 'p1-sr', stats: { spd: 100 } }, spd(90), spd(80)], slow);
  const t1 = resolveTurn(s, { A0: { skill: 2 } }, makeRng(1));
  assert.ok(t1.events.some(e => e.type === 'mod' && e.unit === 'A1' && e.stat === 'atk' && e.mult === 1.2));
  assert.deepEqual(getUnit(t1.state, 'A1').mods, [{ stat: 'atk', mult: 1.2, turns: 1 }]);
  const t2 = resolveTurn(t1.state, {}, makeRng(2));
  assert.deepEqual(getUnit(t2.state, 'A1').mods, []);
});

test('防御デバフは命中すれば付き、外れたら miss', () => {
  const s = battle([{ charId: 'p2-ssr', stats: { spd: 100 } }, spd(90), spd(80)], slow);
  const cmd = { ...allCmds, A0: { skill: 2, target: 'B1' } };
  const hit = resolveTurn(s, cmd, () => 0);
  assert.ok(hit.events.some(e => e.type === 'mod' && e.unit === 'B1' && e.stat === 'def' && e.mult === 0.7));
  const miss = resolveTurn(s, cmd, () => 0.99);
  assert.ok(miss.events.some(e => e.type === 'miss' && e.actor === 'A0' && e.target === 'B1'));
  assert.deepEqual(getUnit(miss.state, 'B1').mods, []);
});

test('防御デバフで受けるダメージが増える', () => {
  const plain = battle([spd(100), spd(90), spd(80)], slow);
  const weak = structuredClone(plain);
  getUnit(weak, 'B0').mods.push({ stat: 'def', mult: 0.5, turns: 1 });
  const d1 = dmgOf(resolveTurn(plain, allCmds, makeRng(5)).events, 'A0', 'B0');
  const d2 = dmgOf(resolveTurn(weak, allCmds, makeRng(5)).events, 'A0', 'B0');
  assert.ok(d2 > d1, `${d2} > ${d1}`);
});

test('毒: ターン終了時にかけた人の攻撃×0.5、3ターンで切れる', () => {
  let s = battle([{ charId: 'p3-sr', stats: { spd: 100 } }, spd(90), spd(80)],
    [{ charId: 'p1-ssr', stats: { hp: 5000, spd: 30 } }, spd(20), spd(10)]);
  let r = resolveTurn(s, { A0: { skill: 1, target: 'B0' } }, () => 0.5);
  assert.ok(r.events.some(e => e.type === 'status' && e.unit === 'B0' && e.status === 'poison' && e.turns === 3));
  const ticks = [...r.events];
  for (let i = 0; i < 3; i++) { r = resolveTurn(r.state, { A0: { skill: 0, target: 'B1' } }, makeRng(i)); ticks.push(...r.events); }
  const p = ticks.filter(e => e.type === 'dot' && e.unit === 'B0');
  assert.equal(p.length, 3);
  for (const e of p) assert.equal(e.amount, Math.round(getUnit(s, 'A0').stats.atk * 0.5));
  assert.deepEqual(getUnit(r.state, 'B0').dots, []);
});

test('身代わり: 味方への単体攻撃を身代わりが受ける', () => {
  const s = battle([spd(100), spd(90), spd(80)], slow);
  const { events } = resolveTurn(s, { A0: { skill: 1 }, B0: { skill: 0, target: 'A1' } }, makeRng(1));
  assert.ok(events.some(e => e.type === 'cover' && e.guard === 'A0' && e.for === 'A1'));
  const d = events.filter(e => e.type === 'damage' && e.actor === 'B0');
  assert.deepEqual(d.map(e => e.target), ['A0']);
});

test('身代わり: 全体攻撃は受けない', () => {
  const s = battle([spd(100), spd(90), spd(80)], [{ charId: 'p1-ssr', stats: { spd: 30 } }, spd(20), spd(10)]);
  const { events } = resolveTurn(s, { A0: { skill: 1 }, B0: { skill: 2 }, B1: { skill: 1 }, B2: { skill: 1 } }, makeRng(1));
  const d = events.filter(e => e.type === 'damage' && e.actor === 'B0').map(e => e.target).sort();
  assert.deepEqual(d, ['A0', 'A1', 'A2']);
  assert.ok(!events.some(e => e.type === 'cover'));
});

test('身代わりはターン終了で解ける', () => {
  const s = battle([spd(100), spd(90), spd(80)], slow);
  const { state } = resolveTurn(s, { A0: { skill: 1 } }, makeRng(1));
  assert.equal(getUnit(state, 'A0').guarding, false);
});

test('カウンター構え: 単体攻撃を受けると反撃する', () => {
  const s = battle([{ charId: 'p2-ssr', stats: { spd: 100 } }, spd(90), spd(80)], slow);
  const { events, state } = resolveTurn(s, { A0: { skill: 1 }, B0: { skill: 0, target: 'A0' } }, () => 0.5);
  const i = events.findIndex(e => e.type === 'counter' && e.unit === 'A0' && e.target === 'B0');
  assert.ok(i >= 0);
  assert.deepEqual([events[i + 1].type, events[i + 1].actor, events[i + 1].target], ['damage', 'A0', 'B0']);
  assert.equal(getUnit(state, 'A0').countering, false);
});

test('ゲージ技: 味方のゲージが増える(上限まで)', () => {
  const s = battle([{ charId: 'p1-sr', stats: { spd: 100 } }, spd(90), spd(80)], slow);
  getUnit(s, 'A2').gauge = 70;
  const r1 = resolveTurn(s, { A0: { skill: 1, target: 'A1' } }, makeRng(1));
  assert.ok(r1.events.some(e => e.type === 'gauge' && e.unit === 'A1' && e.value === 30));
  const r2 = resolveTurn(s, { A0: { skill: 1, target: 'A2' } }, makeRng(1));
  assert.ok(r2.events.some(e => e.type === 'gauge' && e.unit === 'A2' && e.value === 80));
});

test('毒で両陣営が同じターンに全滅したら draw', () => {
  const s = battle([spd(100), spd(90), spd(80)], slow);
  kill(s, 'A1', 'A2', 'B1', 'B2');
  for (const id of ['A0', 'B0']) { getUnit(s, id).hp = 1; getUnit(s, id).dots = [{ kind: 'poison', dmg: 10, turns: 2, from: 'A0' }]; }
  const { state, events } = resolveTurn(s, { A0: { skill: 1 }, B0: { skill: 1 } }, makeRng(1));
  assert.equal(state.winner, 'draw');
  assert.deepEqual(events.at(-1), { type: 'end', winner: 'draw' });
});

test('命中率は下限0.1・上限0.95に収まる', () => {
  const lowFoc = { stats: { foc: 0 }, mods: [] }, highFoc = { stats: { foc: 1000 }, mods: [] };
  assert.equal(statusChance(lowFoc, highFoc, 0), 0.1);
  assert.equal(statusChance(highFoc, lowFoc, 1), 0.95);
  assert.equal(statusChance(lowFoc, lowFoc, 0.5), 0.5);
});

test('継続ダメージ(dot)イベントの hp', () => {
  const s = battle([spd(100), spd(90), spd(80)], slow);
  const b0 = getUnit(s, 'B0'); b0.dots = [{ kind: 'poison', dmg: 30, turns: 2, from: 'A0' }];
  const { events } = resolveTurn(s, { A0: { skill: 1 }, A1: { skill: 1 }, A2: { skill: 1 }, B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } }, makeRng(1));
  const p = events.find(e => e.type === 'dot' && e.unit === 'B0');
  assert.equal(p.hp, b0.stats.hp - p.amount);
});
