import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { getUnit } from '../src/battle/state.js';
import { makeRng } from '../src/battle/rng.js';
import { battle, spd } from './helpers.js';

const fast = [spd(100), spd(90), spd(80)];
const quiet = { A1: { skill: 2, target: 'A1' }, A2: { skill: 2, target: 'A2' }, B1: { skill: 2, target: 'B1' }, B2: { skill: 2, target: 'B2' } };
const traitEv = (events, unit, trait) => events.find(e => e.type === 'trait' && e.unit === unit && e.trait === trait);

test('1度だけ復活: 1回目は HP30% で立ち上がり、2回目は倒れる', () => {
  const s = battle(fast, [{ charId: 'p1-ssr', stats: { spd: 30 } }, spd(20), spd(10)]);
  getUnit(s, 'B0').hp = 1;
  const r1 = resolveTurn(s, { ...quiet, A0: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A0' } }, makeRng(1));
  assert.ok(traitEv(r1.events, 'B0', 'reviveOnce'));
  assert.ok(!r1.events.some(e => e.type === 'faint' && e.unit === 'B0'));
  const b0 = getUnit(r1.state, 'B0');
  assert.equal(b0.alive, true);
  assert.equal(b0.hp, Math.ceil(460 * 0.3));
  b0.hp = 1;
  const r2 = resolveTurn(r1.state, { ...quiet, A0: { skill: 0, target: 'B0' } }, makeRng(2));
  assert.ok(r2.events.some(e => e.type === 'faint' && e.unit === 'B0'));
  assert.ok(!traitEv(r2.events, 'B0', 'reviveOnce'));
});

test('毒無効: 毒が付かず trait イベントが出る', () => {
  const s = battle([{ charId: 'p3-sr', stats: { spd: 100 } }, spd(90), spd(80)], [spd(30), spd(20), spd(10)]);
  const { state, events } = resolveTurn(s, { ...quiet, A0: { skill: 1, target: 'B0' } }, () => 0);
  assert.ok(traitEv(events, 'B0', 'poisonImmune'));
  assert.ok(!events.some(e => e.type === 'status' && e.unit === 'B0'));
  assert.equal(getUnit(state, 'B0').status.poison, 0);
});

test('確率カウンター: 当たりで反撃、外れで反撃なし', () => {
  const s = battle(fast, [{ charId: 'p2-ssr', stats: { spd: 30 } }, spd(20), spd(10)]);
  const cmd = { ...quiet, A0: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' } };
  const hit = resolveTurn(s, cmd, () => 0.1).events;
  assert.ok(traitEv(hit, 'B0', 'counterChance'));
  assert.ok(hit.some(e => e.type === 'counter' && e.unit === 'B0' && e.target === 'A0'));
  const miss = resolveTurn(s, cmd, () => 0.5).events;
  assert.ok(!miss.some(e => e.type === 'counter'));
});

test('先制: 遅くても通常フェーズで先に動き、trait イベントが出る', () => {
  const s = battle([{ charId: 'p1-sr', stats: { spd: 10 } }, spd(90), spd(80)], [spd(95), spd(20), spd(10)]);
  const { events } = resolveTurn(s, {}, makeRng(1));
  const t = events.findIndex(e => e.type === 'trait' && e.unit === 'A0' && e.trait === 'firstStrike');
  const firstAction = events.findIndex(e => e.type === 'action');
  assert.ok(t >= 0 && t < firstAction);
  assert.equal(events[firstAction].actor, 'A0');
});

test('カウンター同士でも反撃は1回で止まる', () => {
  const s = battle([{ charId: 'p2-ssr', stats: { spd: 100 } }, spd(90), spd(80)],
    [{ charId: 'p2-ssr', stats: { spd: 30 } }, spd(20), spd(10)]);
  const { events } = resolveTurn(s, { ...quiet, A0: { skill: 1 }, B0: { skill: 0, target: 'A0' } }, () => 0);
  assert.equal(events.filter(e => e.type === 'counter').length, 1);
});

test('復活 + 毒: 毒で倒れても復活する', () => {
  const s = battle([spd(100), spd(90), spd(80)], [{ charId: 'p1-ssr', stats: { spd: 30 } }, spd(20), spd(10)]);
  const b0 = getUnit(s, 'B0');
  b0.hp = 1; b0.status.poison = 2;
  const { state, events } = resolveTurn(s, { A0: { skill: 1 }, A1: { skill: 1 }, A2: { skill: 1 }, B0: { skill: 0, target: 'A1' }, B1: { skill: 1 }, B2: { skill: 1 } }, makeRng(1));
  assert.ok(events.some(e => e.type === 'poison' && e.unit === 'B0'));
  assert.ok(traitEv(events, 'B0', 'reviveOnce'));
  assert.equal(getUnit(state, 'B0').alive, true);
});

test('復活の trait イベントの hp は立ち上がった後の HP', () => {
  const s = battle(fast, [{ charId: 'p1-ssr', stats: { spd: 30 } }, spd(20), spd(10)]);
  getUnit(s, 'B0').hp = 1;
  const { events } = resolveTurn(s, { ...quiet, A0: { skill: 0, target: 'B0' } }, makeRng(1));
  assert.equal(traitEv(events, 'B0', 'reviveOnce').hp, Math.ceil(460 * 0.3));
  const d = events.find(e => e.type === 'damage' && e.target === 'B0');
  assert.equal(d.hp, 0);
});
