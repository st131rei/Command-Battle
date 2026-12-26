import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { createBattle, skillsOf, canUseSkill } from '../src/battle/state.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';
import { calcDamage } from '../src/battle/damage.js';
import { addSpots, spotCount, banSkill } from '../src/battle/spot.js';

const rng = () => 0.9;
function setup() {
  const team = ['kinpara-ssr-bd', 'ogata-ssr', 'sugai-ssr'].map(charId => ({ charId, stats: CHARACTERS[charId].base }));
  const state = createBattle(team, team);
  const [u, , , t, guard] = state.units;
  return { state, events: [], rng, u, t, guard };
}

import { resolveTurn } from '../src/battle/turn.js';
import { cpuCommands } from '../src/battle/ai.js';

test('フラッシュバンは広域かばう先に発見を重ねる', () => {
  const c = setup(), { u, t, guard } = c;
  Object.assign(guard, { guarding: true, guardWide: true, guardMult: 1 });
  applySkill(c, u, skillsOf(u)[0]);
  assert.deepEqual([spotCount(t), spotCount(guard)], [0, 3]);
});

test('BANで後手の技がMPを使わず不発', () => {
  const { state, u, t } = setup();
  u.mp = t.mp = t.stats.mp;
  u.mods.push({ stat: 'spd', mult: 3, turns: 1 });
  const r = resolveTurn(state, { A0: { skill: 1, target: t.id }, B0: { skill: 1, target: u.id } }, rng);
  assert.ok(r.events.some(e => e.type === 'banned' && e.unit === t.id));
  assert.equal(r.state.units[3].mp, t.mp);
  assert.equal(spotCount(r.state.units[3]), 2);
  assert.equal(r.state.units[0].lastSkill, 'BAN');
});

test('ヘッドショットはかばった相手の発見で威力を決めて消費', () => {
  const c = setup(), { u, t, guard } = c;
  Object.assign(guard, { guarding: true, guardMult: 1 });
  addSpots(c, guard, 3);
  addSpots(c, t, 1);
  const expected = calcDamage(u, guard, 280, rng);
  applySkill(c, u, skillsOf(u)[2], t.id);
  assert.equal(c.events.find(e => e.type === 'damage').amount, expected.amount);
  assert.deepEqual([spotCount(t), spotCount(guard)], [1, 0]);
});

test('制圧射撃は発見を付けてから倍率を計算', () => {
  for (const [before, combo, n] of [[0,false,1],[4,false,5],[0,true,2]]) {
    const c = setup(), { u, t } = c;
    addSpots(c, t, before);
    const s = skillsOf(u)[3];
    applySkill(c, u, combo ? { ...s, ...s.combo.patch } : s);
    assert.equal(spotCount(t), n);
    assert.equal(c.events.find(e => e.type === 'damage').amount, calcDamage(u, t, 100 * n, rng).amount);
  }
});

test('MP不足とBANが重なっても通常攻撃できる', () => {
  const { state, u } = setup();
  u.mp = 0;
  u.ban = { skill: 'フラッシュバン', turns: 2 };
  const cmd = cpuCommands(state, 'A', rng).A0;
  assert.equal(skillsOf(u)[cmd.skill].name, '通常攻撃');
  assert.equal(resolveTurn(state, { A0: cmd }, rng).events.find(e => e.type === 'action' && e.actor === u.id).mp, 0);
});
