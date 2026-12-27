import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { createBattle, skillsOf, canUseSkill } from '../src/battle/state.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';
import { normalizeCommands } from '../src/battle/commands.js';
import { resolveTurn } from '../src/battle/turn.js';
import { calcDamage } from '../src/battle/damage.js';
import { cpuCommands } from '../src/battle/ai.js';
import { createPicker, skillOptions, chooseSkill, targetOptions, tapUnit } from '../src/ui/picker.js';
import { guestCommands } from '../src/net/guest.js';
import { validMessage } from '../src/net/protocol.js';

const rng = () => 0.9;
const buff = { stat: 'atk', mult: 1.3, turns: 2 };
const speed = { stat: 'spd', mult: 1.2, turns: 1 };
const weak = { stat: 'def', mult: 0.8, turns: 2 };
function setup() {
  const team = ['naoto-ssr-bd', 'ogata-ssr', 'sugai-ssr'].map(charId => ({ charId, stats: CHARACTERS[charId].base }));
  const state = createBattle(team, team);
  const [u, ally, other, enemy] = state.units;
  u.gauge = u.gaugeMax;
  return { state, events: [], rng, u, ally, other, enemy };
}

test('クラッカーは命中後、乱数で強化だけを1つ解除', () => {
  for (const roll of [0, 0.9]) {
    const ctx = setup();
    const { u, enemy } = ctx;
    enemy.mods = [buff, weak, speed];
    applySkill({ ...ctx, rng: () => roll }, u, skillsOf(u)[0], enemy.id);
    assert.equal(ctx.events[0].type, 'damage');
    assert.deepEqual(enemy.mods, roll ? [buff, weak] : [weak, speed]);
  }
});

test('プレゼントは弱体を残し、同じ能力の強化も残りターンごと重ねる', () => {
  const ctx = setup();
  const { u, enemy } = ctx;
  u.mods = [buff];
  enemy.mods = [buff, weak, speed];
  applySkill(ctx, u, skillsOf(u)[2], enemy.id);
  assert.deepEqual(enemy.mods, [weak]);
  assert.deepEqual(u.mods, [buff, buff, speed]);
});

test('ピクルスケーキで全員のHP15%とMP10が回復', () => {
  const ctx = setup();
  assert.equal(ctx.u.stats.mp, 50);   // 元の値 100 × mpScale
  for (const a of ctx.state.units.slice(0, 3)) a.hp = a.mp = 1;
  applySkill(ctx, ctx.u, skillsOf(ctx.u)[1], null);
  for (const a of ctx.state.units.slice(0, 3)) {
    assert.equal(a.hp, 1 + Math.round(a.stats.hp * 0.15));
    assert.equal(a.mp, 11);
  }
});

test('祝い済みな音: 倒れた味方がいなければ、対象を選ばずに味方全員の攻撃・防御・速さ・集中を2ターン1.2倍', () => {
  const { state, u } = setup();
  u.gauge = u.gaugeMax;
  const p = createPicker(state, 'A');
  assert.equal(canUseSkill(u, 3, state), true);
  const done = chooseSkill(state, chooseSkill(state, p, 3), 3);
  assert.deepEqual(done.picks.A0, { skill: 3, target: null });
  const { events } = resolveTurn(state, { A0: done.picks.A0 }, rng);
  assert.equal(events.filter(e => e.type === 'revive').length, 0);
  const at = events.findIndex(e => e.type === 'action' && e.actor === 'A0');
  const next = events.findIndex((e, i) => i > at && e.type === 'action');
  const mods = events.slice(at + 1, next < 0 ? undefined : next);
  for (const id of ['A0', 'A1', 'A2']) {
    assert.deepEqual(mods.filter(e => e.type === 'mod' && e.unit === id).map(e => [e.stat, e.mult, e.turns]).sort(),
      [['atk', 1.2, 2], ['def', 1.2, 2], ['foc', 1.2, 2], ['spd', 1.2, 2]]);
  }
});

test('蘇生は戦闘不能の味方を選んで1人だけ復活し、そのターンは行動しない', () => {
  const { state, u, ally, other } = setup();
  assert.equal(u.gaugeMax, 150);
  const p = createPicker(state, 'A');
  for (const a of [ally, other]) Object.assign(a, { alive: false, hp: 0 });
  const pending = chooseSkill(state, p, 3);
  assert.deepEqual(targetOptions(state, pending), ['A1', 'A2']);
  const cmd = tapUnit(state, pending, 'A1').picks.A0;
  assert.deepEqual(cmd, { skill: 3, target: 'A1' });
  const { events } = resolveTurn(state, { A0: cmd }, rng);
  assert.deepEqual(events.filter(e => e.type === 'revive'), [{ type: 'revive', unit: 'A1', hp: Math.ceil(ally.stats.hp * 0.3) }]);
  assert.ok(!events.some(e => e.type === 'action' && e.actor === 'A1'));
});

test('ゲストの蘇生コマンドは受信検査と正規化を通る', () => {
  const { state, enemy } = setup();
  enemy.gauge = enemy.gaugeMax;
  Object.assign(state.units[5], { alive: false, hp: 0 });
  const msg = JSON.parse(JSON.stringify(guestCommands(state, { B0: { skill: 3, target: 'B2' } })));
  assert.ok(validMessage(msg));
  assert.deepEqual(normalizeCommands(state, msg.commands, rng).B0, msg.commands.B0);
});

test('祝福は攻撃と継続ダメージを0.8倍にする', () => {
  const ctx = setup();
  const { u, enemy } = ctx;
  const normal = { ...u, trait: null };
  assert.deepEqual(calcDamage(enemy, u, 100, rng), calcDamage(enemy, normal, 100, rng, { mult: 0.8 }));
  u.dots = [{ kind: 'burn', dmg: 100, turns: 1 }];
  endOfTurn(ctx);
  assert.equal(u.hp, u.stats.hp - 80);
});

test('CPUは強化の有無と戦闘不能を確認し、効果のある相手を選ぶ', () => {
  for (const smart of [0, 1]) {
    const { state, u, ally } = setup();
    u.mp = u.stats.mp;
    const pick = () => cpuCommands(state, 'A', rng, { smart }).A0;
    assert.equal(pick().skill, 3);   // 倒れた味方がいなくても撃てる(味方全員の強化)
    u.gauge = 0;
    // 強化された敵がいなくてもクラッカー(攻撃)は使える。考えて選ぶなら、満タンの味方を回復するより攻撃(2026-12-27)
    assert.equal(pick().skill, smart ? 0 : 1);
    state.units[4].mods = [buff];
    assert.deepEqual(pick(), { skill: 2, target: 'B1' });
    u.mp = 0;
    assert.deepEqual(pick(), { skill: 0, target: 'B1' });
    ally.alive = false;
    u.gauge = u.gaugeMax;
    assert.deepEqual(pick(), { skill: 3, target: 'A1' });
  }
});
