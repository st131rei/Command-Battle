import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPicker, currentUnit, skillOptions, chooseSkill, targetOptions, chooseTarget, back, isComplete, commandsOf } from '../src/ui/picker.js';
import { getUnit } from '../src/battle/state.js';
import { battle } from './helpers.js';

const kill = (s, id) => { const u = getUnit(s, id); u.alive = false; u.hp = 0; };

test('生存している自分の3人を順に選ぶ。倒れた味方は飛ばす', () => {
  const s = battle();
  kill(s, 'A1');
  let p = createPicker(s, 'A');
  assert.equal(currentUnit(p), 'A0');
  p = chooseSkill(s, p, 1);            // guard(自分)→ 即確定
  assert.equal(currentUnit(p), 'A2');
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), null);
  assert.equal(isComplete(p), true);
});

test('MP不足の技・ゲージ不足の必殺技は enabled: false で、選んでも進まない', () => {
  const s = battle();
  getUnit(s, 'A0').mp = 0;
  let p = createPicker(s, 'A');
  const opts = skillOptions(s, p);
  assert.deepEqual(opts.map(o => o.enabled), [true, false, false, false]);
  assert.equal(opts[0].name, '仮タックル');
  assert.equal(chooseSkill(s, p, 1), p);
  assert.equal(chooseSkill(s, p, 3), p);
  getUnit(s, 'A0').gauge = 80;
  assert.equal(skillOptions(s, p)[3].enabled, true);
});

test('単体技は対象待ちになり、生存している敵だけが対象候補', () => {
  const s = battle();
  kill(s, 'B1');
  let p = chooseSkill(s, createPicker(s, 'A'), 0);
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(targetOptions(s, p), ['B0', 'B2']);
  assert.equal(chooseTarget(s, p, 'B1'), p);
  assert.equal(chooseTarget(s, p, 'A1'), p);
  p = chooseTarget(s, p, 'B2');
  assert.equal(currentUnit(p), 'A1');
  assert.deepEqual(commandsOf(p), { A0: { skill: 0, target: 'B2' } });
});

test('味方向けの技は味方が対象候補', () => {
  const s = battle();
  const p = chooseSkill(s, createPicker(s, 'A'), 2);   // buff ally
  assert.deepEqual(targetOptions(s, p), ['A0', 'A1', 'A2']);
});

test('全体技・自分技は対象なしで確定', () => {
  const s = battle([{ charId: 'p1-ssr' }, {}, {}]);
  let p = chooseSkill(s, createPicker(s, 'A'), 2);    // p1-ssr 技3 = 敵全体
  assert.deepEqual(commandsOf(p), { A0: { skill: 2, target: null } });
  assert.deepEqual(targetOptions(s, p), []);
  p = chooseSkill(s, p, 1);                             // A1 guard
  assert.deepEqual(commandsOf(p).A1, { skill: 1, target: null });
});

test('back: 対象待ちを取り消す / 1人前に戻る', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = chooseSkill(s, p, 0);
  p = back(p);
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(targetOptions(s, p), []);
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), 'A1');
  p = back(p);
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(commandsOf(p), {});
  assert.equal(back(createPicker(s, 'A')).index, 0);
});

test('全員選ぶと isComplete、commandsOf が3件', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  for (let i = 0; i < 3; i++) p = chooseTarget(s, chooseSkill(s, p, 0), 'B0');
  assert.equal(isComplete(p), true);
  assert.equal(Object.keys(commandsOf(p)).length, 3);
});

test('途中までの commandsOf は確定ぶんだけ', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B1');
  p = chooseSkill(s, p, 0);   // A1 は対象待ち
  assert.deepEqual(commandsOf(p), { A0: { skill: 0, target: 'B1' } });
  assert.equal(isComplete(p), false);
});

test('B 側の Picker は B の3人だけを扱う', () => {
  const s = battle();
  const p = createPicker(s, 'B');
  assert.deepEqual(p.order, ['B0', 'B1', 'B2']);
  assert.deepEqual(targetOptions(s, chooseSkill(s, p, 0)), ['A0', 'A1', 'A2']);
});
