import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { createBattle, skillsOf, canUseSkill } from '../src/battle/state.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';
import { calcDamage } from '../src/battle/damage.js';
import { addSpots, spotCount, banSkill } from '../src/battle/spot.js';

test('解除・治療・奪取・受取拒否で索敵は移動も消失もしない', () => {
  const c = setup(), { u, t } = c;
  addSpots(c, t, 2);
  for (const kind of ['dispel', 'heal', 'stealBuffs', 'refuse']) {
    const self = kind === 'refuse';
    applySkill(c, self ? t : u, { kind, target: 'enemy', ratio: 0.1, cure: true }, self ? u.id : t.id);
    assert.equal(spotCount(t), 2);
    assert.equal(spotCount(u), 0);
  }
});

const rng = () => 0.9;
function setup() {
  const team = ['naoto-ssr-bd', 'ogata-ssr', 'sugai-ssr'].map(charId => ({ charId, stats: CHARACTERS[charId].base }));
  const state = createBattle(team, team);
  const [u, , , t, guard] = state.units;
  return { state, events: [], rng, u, t, guard };
}

test('索敵の防御倍率、個別の期限と上限更新', () => {
  const c = setup(), { u, t } = c;
  for (const n of [1, 3]) {
    addSpots(c, t, n - spotCount(t));
    const stats = { ...t.stats, def: t.stats.def * 0.85 ** n };
    assert.deepEqual(calcDamage(u, t, 200, rng), calcDamage(u, { ...t, stats, spots: [] }, 200, rng));
  }
  endOfTurn(c);
  addSpots(c, t, 3);
  assert.deepEqual(t.spots.map(s => s.turns).sort(), [4, 4, 5, 5, 5]);
  for (let i = 0; i < 4; i++) endOfTurn(c);
  assert.equal(spotCount(t), 3);
  endOfTurn(c);
  assert.equal(spotCount(t), 0);
});

test('BANは最大MP、直近の技で上書きし3ターンで解除', () => {
  const c = setup(), { u, t } = c;
  banSkill(c, u, t);
  const skills = skillsOf(t).slice(0, 3);
  assert.equal(skills.find(s => s.name === t.ban.skill).mp, Math.max(...skills.map(s => s.mp || 0)));
  t.lastSkill = skills[1].name;
  banSkill(c, u, t);
  endOfTurn(c);
  assert.equal(canUseSkill(t, 1, c.state), false);
  endOfTurn(c);
  assert.equal(canUseSkill(t, 1, c.state), false);
  endOfTurn(c);
  assert.ok(canUseSkill(t, 1, c.state));
});

test('索敵は画面に出す今の防御にも入る', async () => {
  const { effectiveStat } = await import('../src/battle/damage.js');
  const u = { stats: { def: 100 }, mods: [], spots: [{ turns: 5 }, { turns: 5 }] };
  assert.equal(Math.round(effectiveStat(u, 'def') * 100), Math.round(100 * 0.85 ** 2 * 100));
  assert.equal(Math.round(effectiveStat({ stats: { foc: 100 }, mods: [], spots: [{ turns: 5 }] }, 'foc')), 85);
});
