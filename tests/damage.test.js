import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveStat, calcDamage } from '../src/battle/damage.js';
import { unit } from './helpers.js';
import { BALANCE } from '../src/data/balance.js';

const hi = () => 0.99;
const lo = () => 0;

test('防御100で defK を100から40にするとダメージは4/7倍', t => {
  const saved = BALANCE.defK;
  t.after(() => { BALANCE.defK = saved; });
  const damage = () => calcDamage(unit({ stats: { atk: 10000 } }), unit({ stats: { def: 100 } }), 100, hi).amount;
  BALANCE.defK = 100;
  const base = damage();
  BALANCE.defK = 40;
  assert.ok(Math.abs(damage() / base - 4 / 7) < 0.001);
});

test('集中292では1.5倍だけで確定せず、1.2倍を重ねると会心確定', () => {
  const hit = (roll, ...buffs) => calcDamage(unit({
    stats: { foc: 292 }, mods: buffs.map(mult => ({ stat: 'foc', mult })),
  }), unit(), 100, () => roll).crit;
  assert.equal(hit(0.583), true);
  assert.equal(hit(0.584), false);
  assert.equal(hit(0.875, 1.5), true);
  assert.equal(hit(0.876, 1.5), false);
  assert.equal(hit(0.999999, 1.5, 1.2), true);
});

test('深層解放で会心率が100%を超えても会心倍率は1回だけ掛かる', () => {
  const hit = crit => calcDamage(unit({ stats: { foc: 500 }, deep: { crit, dmgUp: 0 } }), unit(), 100, hi);
  assert.equal(hit(0).crit, true);
  assert.deepEqual(hit(0.1), hit(0));
});

test('ダメージは最低1', () => {
  const r = calcDamage(unit({ stats: { atk: 1 } }), unit({ stats: { def: 9999 } }), 10, lo);
  assert.equal(r.amount, 1);
});

test('会心は集中力で起き、設定した倍率が掛かる', () => {
  const tgt = unit({ element: 'earth' });
  const crit = calcDamage(unit({ stats: { foc: 400, atk: 2000 } }), tgt, 100, (() => { const xs = [0.1, 0.99]; let i = 0; return () => xs[i++]; })());
  const none = calcDamage(unit({ stats: { foc: 0, atk: 2000 } }), tgt, 100, (() => { const xs = [0.1, 0.99]; let i = 0; return () => xs[i++]; })());
  assert.equal(crit.crit, true);
  assert.equal(none.crit, false);
  const ratio = crit.amount / none.amount;
  assert.ok(Math.abs(ratio - BALANCE.critMultiplier) < 0.02, `ratio ${ratio}`);
});

test('effectiveStat は mods の積を掛ける', () => {
  const u = unit({ stats: { atk: 100 }, mods: [
    { stat: 'atk', mult: 1.3, turns: 1 }, { stat: 'atk', mult: 0.5, turns: 1 }, { stat: 'def', mult: 2, turns: 1 },
  ] });
  assert.equal(effectiveStat(u, 'atk'), 65);
});

test('opts.mult がダメージに掛かる', () => {
  const a = unit({ stats: { atk: 2000 } }), d = unit({ element: 'earth' });
  const base = calcDamage(a, d, 100, hi).amount;
  const boosted = calcDamage(a, d, 100, hi, { mult: 1.2 }).amount;
  assert.ok(Math.abs(boosted / base - 1.2) < 0.02, `${boosted}/${base}`);
});

