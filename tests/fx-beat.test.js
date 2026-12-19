import test from 'node:test';
import assert from 'node:assert/strict';
import { planFx, playBeatFx } from '../src/ui/fx/beat.js';

test('全体攻撃は人数分の着弾と一度の会心フラッシュ', () => {
  const fx = ['damage', 'crit', 'crit'].flatMap((kind, unit) => [
    { type: 'shake', unit }, { type: 'number', unit, kind },
  ]);
  assert.deepEqual(planFx(fx).map(f => [f.preset, f.primary, f.grouped]),
    [['all', false, true], ['crit', true, true], ['crit', false, true]]);
});

test('復活と回復は両方残す', () => {
  const plan = planFx([{ type: 'revive' }, { type: 'number', kind: 'heal' }]);
  assert.equal(plan[0].type, 'revive');
  assert.equal(plan[1].preset, 'heal');
});

test('弱体は下向き、低品質は粒子を減らす', () => {
  const calls = [];
  const stage = { layer: {}, card: () => ({}), fxc: { rise: (...args) => calls.push(args.at(-1)) } };
  const scope = { clock: { speed: () => 2 }, alive: () => true };
  for (const quality of ['low', 'high']) {
    playBeatFx({ stage, scope, quality }, { ms: 300, fx: [{ type: 'aura', dir: 'down' }] }, []);
  }
  assert.equal(calls[0].dir, 'down');
  assert.ok(calls[0].count < calls[1].count);
});
