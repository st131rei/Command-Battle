// バトルの細かい不具合の回帰テスト(2026-12-27 点検)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, skillsOf } from '../src/battle/state.js';
import { applySkill } from '../src/battle/effects.js';
import { resolveTurn } from '../src/battle/turn.js';
import { addSpots } from '../src/battle/spot.js';
import { dogFaint } from '../src/battle/dog.js';
import { makeRng } from '../src/battle/rng.js';
import { cpuCommands } from '../src/battle/ai.js';
import { CHARACTERS } from '../src/data/characters.js';

const f = (id, s = {}) => ({ charId: id, stats: { ...CHARACTERS[id].base, ...s } });

test('ゴールデンタイムが敵のアレンに当たるときも、まつむらに付いた索敵は会心に効かない', () => {
  const st = createBattle([f('matsumura-ssr-dog', { foc: 200 })], [f('matsumura-ssr-dog', { hp: 99999 })]);
  const [a, b] = st.units;
  b.dog.hp = b.dog.max = 99999;
  const ctx = { state: st, events: [], rng: () => 0.3 };
  addSpots(ctx, a, 5);
  applySkill(ctx, a, { ...skillsOf(a)[3], hits: 1 }, null, { ult: true });
  const unitCrit = ctx.events.filter(e => e.type === 'damage' && e.actor === a.id).map(e => e.crit);
  const dogCrit = ctx.events.filter(e => e.type === 'dogDamage').map(e => e.crit);
  assert.equal(unitCrit[0], true);
  assert.deepEqual(dogCrit, [true]);
});

