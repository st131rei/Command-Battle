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

test('閃光弾は広域かばう先に索敵を重ねる', () => {
  const c = setup(), { u, t, guard } = c;
  Object.assign(guard, { guarding: true, guardWide: true, guardMult: 1 });
  applySkill(c, u, skillsOf(u)[0]);
  assert.deepEqual([spotCount(t), spotCount(guard)], [0, 3]);
});

test('BANで後手の技は、MPを使わず通常攻撃になる(狙っていた敵へ)', () => {
  const { state, u, t } = setup();
  u.mp = t.mp = t.stats.mp;
  u.mods.push({ stat: 'spd', mult: 3, turns: 1 });
  const r = resolveTurn(state, { A0: { skill: 1, target: t.id }, B0: { skill: 1, target: u.id } }, rng);
  assert.ok(r.events.some(e => e.type === 'banned' && e.unit === t.id));
  assert.equal(r.events.find(e => e.type === 'action' && e.actor === t.id).name, '通常攻撃');
  assert.ok(r.events.some(e => e.type === 'damage' && e.actor === t.id && e.target === u.id));
  assert.equal(r.state.units[3].mp, t.mp);
  assert.equal(spotCount(r.state.units[3]), 2);
  assert.equal(r.state.units[0].lastSkill, 'BAN');
});

test('狙撃はかばった相手の索敵で威力を決め、索敵は消えない', () => {
  const c = setup(), { u, t, guard } = c;
  Object.assign(guard, { guarding: true, guardMult: 1 });
  addSpots(c, guard, 3);
  addSpots(c, t, 1);
  const expected = calcDamage(u, guard, 240, rng);
  applySkill(c, u, skillsOf(u)[2], t.id);
  assert.equal(c.events.find(e => e.type === 'damage').amount, expected.amount);
  assert.deepEqual([spotCount(t), spotCount(guard)], [1, 3]);
});

test('制圧射撃は索敵を付けてから倍率を計算', () => {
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
  u.ban = { skill: '閃光弾', turns: 2 };
  const cmd = cpuCommands(state, 'A', rng).A0;
  assert.equal(skillsOf(u)[cmd.skill].name, '通常攻撃');
  assert.equal(resolveTurn(state, { A0: cmd }, rng).events.find(e => e.type === 'action' && e.actor === u.id).mp, 0);
});

import { normalizeCommands } from '../src/battle/commands.js';
import { guestCommands, guestDraft } from '../src/net/guest.js';
import { validMessage } from '../src/net/protocol.js';

test('BANは指定した0〜2番を封じ、不正・未指定なら直近の技か最大MPを選ぶ', () => {
  const { state, u, t } = setup();
  u.mp = t.mp = 100;
  const cmd = ban => ({ A0: { skill: 1, target: t.id, ban } });
  const normalized = ban => normalizeCommands(state, cmd(ban), rng).A0.ban;
  t.lastSkill = skillsOf(t)[3].name;
  assert.equal(normalized(), 1);
  t.lastSkill = skillsOf(t)[2].name;
  for (const bad of [undefined, -1, 3, '1', 0.5]) assert.equal(normalized(bad), 2);
  for (const i of [0, 1, 2]) {
    const r = resolveTurn(state, cmd(i), rng);
    assert.equal(r.events.find(e => e.type === 'ban').skill, skillsOf(t)[i].name);
  }
});

test('ゲストの下書きと確定でBANの0番を送れる', () => {
  const commands = { B0: { skill: 1, target: 'A0', ban: 0 } };
  const view = { turn: 1 };
  for (const m of [guestDraft(view, commands).out, guestCommands(view, commands)]) {
    assert.ok(validMessage(m));
    assert.deepEqual(JSON.parse(JSON.stringify(m)).commands, commands);
  }
});

test('全体技の索敵は、先に全員へまとめて付けてから、まとめて攻撃する', () => {
  for (const i of [0, 3]) {
    const c = setup(), { u } = c;
    applySkill(c, u, skillsOf(u)[i]);
    const order = c.events.filter(e => e.type === 'spot' || e.type === 'damage').map(e => e.type);
    assert.deepEqual(order, ['spot', 'spot', 'spot', 'damage', 'damage', 'damage'], skillsOf(u)[i].name);
  }
});
