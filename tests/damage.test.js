import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elementMultiplier, effectiveStat, calcDamage } from '../src/battle/damage.js';
import { unit } from './helpers.js';

const hi = () => 0.99;
const lo = () => 0;

test('相性表は4すくみ', () => {
  assert.equal(elementMultiplier('fire', 'wind'), 1.3);
  assert.equal(elementMultiplier('wind', 'fire'), 0.75);
  assert.equal(elementMultiplier('fire', 'earth'), 1);
  assert.equal(elementMultiplier('water', 'fire'), 1.3);
  assert.equal(elementMultiplier('fire', 'fire'), 1);
});

test('有利 > 相性なし > 不利(同じ攻撃者・同じステータス)', () => {
  const atk = unit({ element: 'fire' });
  const dmg = el => calcDamage(atk, unit({ id: 'B0', side: 'B', element: el }), 100, hi).amount;
  const adv = dmg('wind'), neu = dmg('earth'), dis = dmg('water');
  assert.ok(adv > neu, `${adv} > ${neu}`);
  assert.ok(neu > dis, `${neu} > ${dis}`);
});

test('乱数幅の下限でも有利は相性なしの上限より大きい', () => {
  const atk = unit({ element: 'fire' });
  const adv = calcDamage(atk, unit({ element: 'wind' }), 100, lo).amount;
  const neu = calcDamage(atk, unit({ element: 'earth' }), 100, hi).amount;
  assert.ok(adv > neu, `${adv} > ${neu}`);
});

test('ダメージは最低1', () => {
  const r = calcDamage(unit({ stats: { atk: 1 } }), unit({ stats: { def: 9999 } }), 10, lo);
  assert.equal(r.amount, 1);
});

test('会心は集中力で起き、1.5倍', () => {
  const tgt = unit({ element: 'earth' });
  const crit = calcDamage(unit({ stats: { foc: 400, atk: 2000 } }), tgt, 100, (() => { const xs = [0.1, 0.99]; let i = 0; return () => xs[i++]; })());
  const none = calcDamage(unit({ stats: { foc: 0, atk: 2000 } }), tgt, 100, (() => { const xs = [0.1, 0.99]; let i = 0; return () => xs[i++]; })());
  assert.equal(crit.crit, true);
  assert.equal(none.crit, false);
  const ratio = crit.amount / none.amount;
  assert.ok(Math.abs(ratio - 1.5) < 0.02, `ratio ${ratio}`);
});

test('effectiveStat は mods の積を掛ける', () => {
  const u = unit({ stats: { atk: 100 }, mods: [
    { stat: 'atk', mult: 1.3, turns: 1 }, { stat: 'atk', mult: 0.5, turns: 1 }, { stat: 'def', mult: 2, turns: 1 },
  ] });
  assert.equal(effectiveStat(u, 'atk'), 65);
});

test('opts.mult がダメージに掛かる', () => {
  const a = unit(), d = unit({ element: 'earth' });
  const base = calcDamage(a, d, 100, hi).amount;
  const boosted = calcDamage(a, d, 100, hi, { mult: 1.2 }).amount;
  assert.ok(Math.abs(boosted / base - 1.2) < 0.02, `${boosted}/${base}`);
});

test('elem 倍率を結果に含める', () => {
  assert.equal(calcDamage(unit(), unit({ element: 'wind' }), 100, hi).elem, 1.3);
});
