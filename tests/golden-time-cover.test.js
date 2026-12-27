// ゴールデンタイム(アレンの全体攻撃)も、死ぬ気でかばうならほかの全体攻撃と同じくかばわれる(2026-12-28 ユーザー指示)
// ふつうのかばうは全体攻撃なのでかばえない。反撃は起きない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { createBattle, skillsOf } from '../src/battle/state.js';
import { applySkill } from '../src/battle/effects.js';
import { calcDamage } from '../src/battle/damage.js';

const rng = () => 0.5;
const f = id => ({ charId: id, stats: CHARACTERS[id].base });
const trainer = { charId: 'matsumura-ssr-dog', stats: { hp: 540, mp: 30, atk: 120, def: 95, spd: 95, foc: 60 } };
const foe = { charId: 'p1-sr', stats: { ...trainer.stats, hp: 5000 } };

function units(right) {
  const state = createBattle([trainer], right);
  const ctx = { state, events: [], rng };
  const [a, ...enemies] = state.units;
  const of = type => ctx.events.filter(e => e.type === type);
  return { ctx, a, enemies, of, golden: () => applySkill(ctx, a, skillsOf(a)[3]) };
}

test('死ぬ気でかばうは、ゴールデンタイムでほかの味方への分を代わりに受け、被ダメ倍率が掛かる', () => {
  const { a, enemies: [b0, b1], of, golden } = units([foe, { ...foe }]);
  Object.assign(b1, { guarding: true, guardWide: true, guardMult: 1.2 });
  b0.countering = true;
  golden();
  assert.equal(of('cover').filter(e => e.guard === b1.id && e.for === b0.id).length, 3);
  assert.equal(of('damage').filter(e => e.target === b0.id).length, 0);
  assert.equal(of('damage').filter(e => e.target === b1.id).length, 6);
  assert.equal(of('counter').length, 0);
  const [covered, own] = of('damage');
  assert.equal(covered.amount, calcDamage(a, b1, 60, rng, { mult: 1.2 }).amount);
  assert.equal(own.amount, calcDamage(a, b1, 60, rng).amount);
});

test('ふつうのかばうは、ゴールデンタイムをかばわない', () => {
  const { enemies: [b0, b1], of, golden } = units([foe, { ...foe }]);
  Object.assign(b1, { guarding: true, guardWide: false, guardMult: 1.3 });
  golden();
  assert.equal(of('cover').length, 0);
  assert.equal(of('damage').filter(e => e.target === b0.id).length, 3);
});

test('死ぬ気でかばうは、敵のアレンへのゴールデンタイムもかばい、まての倍率も乗る', () => {
  const run = (stay, guardSkill) => {
    const ctx = { state: createBattle([f('matsumura-ssr-dog')], [f('matsumura-ssr-dog'), f('ogata-ssr')]), events: [], rng };
    const [owner, enemy, g] = ctx.state.units;
    owner.stay = stay;
    if (guardSkill === 'wide') applySkill(ctx, g, CHARACTERS['ogata-ssr'].skills[1]);
    if (guardSkill === 'single') Object.assign(g, { guarding: true, guardWide: false, guardMult: 1 });
    ctx.events.length = 0;
    applySkill(ctx, owner, CHARACTERS['matsumura-ssr-dog'].skills[3]);
    const ev = ctx.events;
    return {
      dog: ev.filter(e => e.type === 'dogDamage' && e.owner === enemy.id).length,
      cover: ev.filter(e => e.type === 'cover' && e.guard === g.id && e.for === enemy.id + ':dog').length,
      guardHits: ev.filter(e => e.type === 'damage' && e.target === g.id).map(e => e.amount),
    };
  };
  const base = run(0, 'wide'), boosted = run(1, 'wide');
  assert.equal(base.dog, 0);
  assert.equal(base.cover, 3);
  // おがたが受ける分: 敵まつむらの分・アレンの分・自分の分 × 3ヒット
  assert.equal(base.guardHits.length, 9);
  boosted.guardHits.forEach((d, i) => assert.ok(Math.abs(d - base.guardHits[i] * 1.3) <= 1, `${d} ≒ ${base.guardHits[i]}×1.3`));
  const single = run(0, 'single');
  assert.equal(single.dog, 3);
  assert.equal(single.cover, 0);
});
