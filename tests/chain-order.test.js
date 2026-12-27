import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { getUnit } from '../src/battle/state.js';
import { battle, spd } from './helpers.js';

// 2026-12-28 ユーザー指示: スモールの2回目の必殺技も連携の組に入れ、相手の行動を間に入れない
const mid = () => 0.5;
const tank = [{ stats: { hp: 99999, spd: 30 } }, { stats: { hp: 99999, spd: 20 } }, { stats: { hp: 99999, spd: 10 } }];
const full = (s, ...ids) => ids.forEach(id => { const u = getUnit(s, id); u.gauge = u.gaugeMax; });
const bGuard = { B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } };
const acts = events => events.filter(e => e.type === 'action').map(e => [e.actor, e.skillIndex]);

test('連携: スモールの2回目の必殺技は、一番早い必殺のキャラの番に連携でまとめて撃つ(1回目は自分の番)', () => {
  const s = battle([spd(5), spd(90), spd(80)], tank);
  getUnit(s, 'A0').trait2 = 'small';
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 0, target: 'B0', second: { skill: 3, target: 'B0' } }, A1: { skill: 3, target: 'B0' }, A2: { skill: 0, target: 'B0' } }, mid);
  assert.deepEqual(acts(events), [['A1', 3], ['A0', 3], ['A2', 0], ['B0', 1], ['B1', 1], ['B2', 1], ['A0', 0]]);
  assert.deepEqual(events.filter(e => e.type === 'combo').map(e => e.count), [2, 2]);
  // スモールの知らせは、その必殺技の直前に出る
  const i = events.findIndex(e => e.type === 'action' && e.actor === 'A0' && e.skillIndex === 3);
  const before = events.slice(0, i).filter(e => e.type === 'trait' && e.unit === 'A0');
  assert.equal(before.at(-1)?.trait, 'small');
});

test('連携: スモールのキャラが一番早ければ、1回目の技 → 連携 の順', () => {
  const s = battle([spd(100), spd(5), spd(80)], tank);
  getUnit(s, 'A0').trait2 = 'small';
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 0, target: 'B0', second: { skill: 3, target: 'B0' } }, A1: { skill: 3, target: 'B0' }, A2: { skill: 0, target: 'B0' } }, mid);
  assert.deepEqual(acts(events), [['A0', 0], ['A0', 3], ['A1', 3], ['A2', 0], ['B0', 1], ['B1', 1], ['B2', 1]]);
  assert.deepEqual(events.filter(e => e.type === 'combo').map(e => e.count), [2, 2]);
});

test('連携: スモールの1回目の必殺技も、ほかの必殺技とまとめて撃ち、2回目は自分の番', () => {
  const s = battle([spd(5), spd(90), spd(80)], tank);
  getUnit(s, 'A0').trait2 = 'small';
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B0', second: { skill: 0, target: 'B0' } }, A1: { skill: 3, target: 'B0' }, A2: { skill: 0, target: 'B0' } }, mid);
  assert.deepEqual(acts(events), [['A1', 3], ['A0', 3], ['A2', 0], ['B0', 1], ['B1', 1], ['B2', 1], ['A0', 0]]);
});

test('連携: なかた SSR の「かばう → 必殺技」は、かばうが最初、必殺技は連携の中で撃つ', () => {
  const s = battle([{ charId: 'nakata-ssr', stats: { spd: 5 } }, spd(90), spd(80)], tank);
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 1, second: { skill: 3, target: 'B0' } }, A1: { skill: 3, target: 'B0' }, A2: { skill: 0, target: 'B0' } }, mid);
  assert.deepEqual(acts(events), [['A0', 1], ['A1', 3], ['A0', 3], ['A2', 0], ['B0', 1], ['B1', 1], ['B2', 1]]);
  assert.deepEqual(events.filter(e => e.type === 'combo').map(e => e.count), [2, 2]);
});

test('連携: スモールの2回目の必殺技だけのとき(連携でない)は、今までどおり自分の番に撃つ', () => {
  const s = battle([spd(5), spd(90), spd(80)], tank);
  getUnit(s, 'A0').trait2 = 'small';
  full(s, 'A0');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 0, target: 'B0', second: { skill: 3, target: 'B0' } }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' } }, mid);
  assert.deepEqual(acts(events), [['A1', 0], ['A2', 0], ['B0', 1], ['B1', 1], ['B2', 1], ['A0', 0], ['A0', 3]]);
  assert.equal(events.some(e => e.type === 'combo'), false);
});
