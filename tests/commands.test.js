import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getUnit, aliveUnits, enemySide, canUseSkill } from '../src/battle/state.js';
import { normalizeCommands, actionOrder } from '../src/battle/commands.js';
import { makeRng } from '../src/battle/rng.js';
import { battle, spd } from './helpers.js';

test('createBattle: ID・満タン・ゲージ0・winner null', () => {
  const s = battle();
  assert.deepEqual(s.units.map(u => u.id), ['A0', 'A1', 'A2', 'B0', 'B1', 'B2']);
  assert.equal(s.turn, 1);
  assert.equal(s.winner, null);
  for (const u of s.units) {
    assert.equal(u.hp, u.stats.hp);
    assert.equal(u.mp, u.stats.mp);
    assert.equal(u.gauge, 0);
    assert.equal(u.gaugeMax, 80);
    assert.equal(u.alive, true);
  }
  assert.equal(getUnit(s, 'B1').side, 'B');
  assert.equal(enemySide('A'), 'B');
  assert.equal(aliveUnits(s, 'A').length, 3);
});

test('canUseSkill: 技1は常に、技2・3は MP、必殺技はゲージ', () => {
  const u = battle().units[0];
  assert.equal(canUseSkill(u, 0), true);
  assert.equal(canUseSkill(u, 1), true);
  u.mp = 0;
  assert.equal(canUseSkill(u, 0), true);
  assert.equal(canUseSkill(u, 1), false);
  assert.equal(canUseSkill(u, 3), false);
  u.gauge = u.gaugeMax;
  assert.equal(canUseSkill(u, 3), true);
});

test('未指定のキャラは技1・生きている敵が対象', () => {
  const s = battle();
  const n = normalizeCommands(s, { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B1' }, A2: { skill: 0, target: 'B2' } }, makeRng(1));
  for (const id of ['B0', 'B1', 'B2']) {
    assert.equal(n[id].skill, 0);
    assert.match(n[id].target, /^A[012]$/);
  }
  assert.equal(n.A1.target, 'B1');
});

test('時間切れの自動対象はランダム(シードで変わる)', () => {
  const s = battle();
  const targets = new Set();
  for (let seed = 1; seed <= 20; seed++) targets.add(normalizeCommands(s, {}, makeRng(seed)).A0.target);
  assert.ok(targets.size > 1);
});

test('不正なコマンドは技1に置き換え', () => {
  const s = battle();
  getUnit(s, 'A1').mp = 0;
  getUnit(s, 'B2').alive = false; getUnit(s, 'B2').hp = 0;
  const n = normalizeCommands(s, {
    A0: { skill: 7, target: 'B0' },          // 範囲外
    A1: { skill: 1, target: null },          // MP 不足(guard 5)
    A2: { skill: 3, target: 'B0' },          // ゲージ不足
    B0: { skill: 0, target: 'Z9' },          // 存在しない対象
    B1: { skill: 0, target: 'B2' },          // 味方(しかも倒れている)を攻撃
    B2: { skill: 0, target: 'A0' },          // 倒れたユニット自身
  }, makeRng(3));
  assert.equal(n.A0.skill, 0);
  assert.equal(n.A1.skill, 0);
  assert.equal(n.A2.skill, 0);
  for (const id of ['A0', 'A1', 'A2']) assert.match(n[id].target, /^B[01]$/);
  assert.match(n.B0.target, /^A[012]$/);
  assert.match(n.B1.target, /^A[012]$/);
  assert.equal(n.B2, undefined);
});

test('味方向けの技に敵を指定したら味方に直る / 範囲技は target null', () => {
  const s = battle();
  const n = normalizeCommands(s, {
    A0: { skill: 2, target: 'B0' },   // p2-sr の技3 = buff ally
    A1: { skill: 1, target: 'B0' },   // guard self
  }, makeRng(1));
  assert.equal(n.A0.skill, 2);
  assert.match(n.A0.target, /^A[012]$/);
  assert.equal(n.A1.skill, 1);
  assert.equal(n.A1.target, null);
});

test('通常の技は実効素早さの高い順', () => {
  const s = battle([spd(100), spd(50), spd(80)], [spd(90), spd(60), spd(70)]);
  const o = actionOrder(s, normalizeCommands(s, {}, makeRng(1)), makeRng(1));
  assert.deepEqual(o, ['A0', 'B0', 'A2', 'B2', 'B1', 'A1']);
});

test('素早さのバフが行動順に効く', () => {
  const s = battle([spd(100), spd(50), spd(80)], [spd(90), spd(60), spd(70)]);
  getUnit(s, 'A1').mods.push({ stat: 'spd', mult: 3, turns: 1 });
  const o = actionOrder(s, normalizeCommands(s, {}, makeRng(1)), makeRng(1));
  assert.equal(o[0], 'A1');
});

test('必殺技も通常の技と一緒に素早さ順', () => {
  const s = battle([spd(100), spd(50), spd(80)], [spd(90), spd(60), spd(70)]);
  for (const id of ['A1', 'B0']) getUnit(s, id).gauge = 80;
  const n = normalizeCommands(s, { A1: { skill: 3, target: 'B0' }, B0: { skill: 3, target: 'A0' } }, makeRng(1));
  assert.deepEqual(actionOrder(s, n, makeRng(1)), ['A0', 'B0', 'A2', 'B2', 'B1', 'A1']);
});

test('同じ素早さの順番は乱数で決まる', () => {
  const s = battle([spd(50), spd(50), spd(50)], [spd(50), spd(50), spd(50)]);
  const firsts = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    firsts.add(actionOrder(s, normalizeCommands(s, {}, makeRng(seed)), makeRng(seed))[0]);
  }
  assert.ok(firsts.size > 1);
});

test('先制は素早さより前。必殺技でも同じ', () => {
  const s = battle([{ charId: 'p1-sr', stats: { spd: 10 } }, spd(100), spd(80)], [spd(90), spd(60), spd(70)]);
  assert.equal(actionOrder(s, normalizeCommands(s, {}, makeRng(1)), makeRng(1))[0], 'A0');
  getUnit(s, 'A0').gauge = 80;
  const n = normalizeCommands(s, { A0: { skill: 3, target: 'B0' } }, makeRng(1));
  assert.equal(actionOrder(s, n, makeRng(1))[0], 'A0');
});

import { mergeCommands } from '../src/battle/commands.js';

test('mergeCommands: 各プレイヤーは自分の側のユニットにしか命令できない', () => {
  const m = mergeCommands(
    { A0: { skill: 0, target: 'B0' }, B0: { skill: 1, target: null } },
    { B1: { skill: 0, target: 'A0' }, A1: { skill: 2, target: 'A2' } },
  );
  assert.deepEqual(m, { A0: { skill: 0, target: 'B0' }, B1: { skill: 0, target: 'A0' } });
  assert.deepEqual(mergeCommands(null, undefined), {});
});
