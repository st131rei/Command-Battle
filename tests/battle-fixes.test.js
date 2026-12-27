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

test('蘇生されたキャラは、倒れる前のかばうの構えを持ち越さない', () => {
  const st = createBattle([f('ogata-sr', { spd: 300 }), f('naoto-ssr-bd', { spd: 100 }), f('p2-sr', { spd: 1 })],
    [f('p1-sr', { atk: 5000, spd: 200 }), f('p1-sr', { spd: 10 }), f('p1-sr', { spd: 5 })]);
  st.units[1].gauge = st.units[1].gaugeMax;
  const cmds = { A0: { skill: 1 }, A1: { skill: 3, target: 'A0' }, A2: { skill: 0, target: 'B0' },
    B0: { skill: 0, target: 'A0' }, B1: { skill: 0, target: 'A2' }, B2: { skill: 0, target: 'A2' } };
  const { state, events } = resolveTurn(st, cmds, () => 0.5);
  const types = events.map(e => e.type);
  assert.ok(types.includes('stance') && types.includes('faint') && types.includes('revive'));
  const after = events.slice(types.indexOf('revive'));
  assert.deepEqual(after.filter(e => e.type === 'cover'), []);
  assert.equal(state.units[0].alive, true);
});

test('蘇生でかばう・反撃の構えが解ける', () => {
  const st = createBattle([f('naoto-ssr-bd'), f('p2-sr')], [f('p1-sr')]);
  const [n, mate] = st.units;
  Object.assign(mate, { alive: false, hp: 0, guarding: true, guardMult: 1.3, guardWide: true, countering: true });
  const ctx = { state: st, events: [], rng: () => 0.5 };
  applySkill(ctx, n, skillsOf(n)[3], mate.id, { ult: true });
  assert.equal(mate.alive, true);
  assert.deepEqual([mate.guarding, mate.guardMult, mate.guardWide, mate.countering], [false, 1, false, false]);
});

test('CPU のなおと〈バースデーボーイ〉は、強化された敵がいなくてもクラッカーを使う', () => {
  const st = createBattle([f('naoto-ssr-bd'), f('p1-sr'), f('p1-sr')], [f('p1-sr'), f('p1-sr'), f('p1-sr')]);
  st.units[0].hp -= 50;
  const counts = {};
  const rng = makeRng(1);
  for (let i = 0; i < 500; i++) {
    const k = cpuCommands(st, 'A', rng, { smart: 0 }).A0.skill;
    counts[k] = (counts[k] || 0) + 1;
  }
  assert.ok(counts[0] > 0, JSON.stringify(counts));
});

test('途中で MP が減って技1になっても、選んでいた敵を狙う', () => {
  const hits = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const st = createBattle([f('sugai-ssr', { spd: 1, hp: 9999, mp: 20 }), f('p1-sr', { spd: 1 }), f('p1-sr', { spd: 1 })],
      [f('matsumura-ssr-dog', { spd: 500, hp: 9999 }), f('p1-sr', { hp: 9999 }), f('p1-sr', { hp: 9999 })]);
    st.units[0].mp = 10;
    const cmds = { A0: { skill: 1, target: 'B1' }, A1: { skill: 1 }, A2: { skill: 1 }, B0: { skill: 2 }, B1: { skill: 1 }, B2: { skill: 1 } };
    const { events } = resolveTurn(st, cmds, makeRng(seed));
    const i = events.findIndex(e => e.type === 'action' && e.actor === 'A0');
    assert.equal(events[i].skillIndex, 0);
    const d = events.slice(i).find(e => (e.type === 'damage' || e.type === 'dogDamage') && e.actor === 'A0');
    hits.add(d.target ?? d.owner + ':dog');
  }
  assert.deepEqual([...hits], ['B1']);
});

test('倒れたキャラの全体攻撃は、残りのアレンに当たらない', () => {
  const all = { name: '全体', kind: 'attack', target: 'enemyAll', power: 100, mp: 0 };
  const setup = hp => {
    const st = createBattle([f('p2-sr', { foc: 0, hp: 100 })],
      [f('ogata-ssr-post', { hp: 99999 }), f('matsumura-ssr-dog', { hp: 99999 }), f('matsumura-ssr-dog', { hp: 99999 })]);
    const [a, post] = st.units;
    for (const u of st.units.slice(2)) u.dog.hp = u.dog.max = 99999;
    Object.assign(post, { guarding: true, guardWide: true, guardMult: 1, hp: hp ?? post.hp });
    st.parcels = [{ from: post.id, to: a.id, power: 99999, due: 99 }];
    const ctx = { state: st, events: [], rng: () => 0.5 };
    applySkill(ctx, a, all, null, {});
    return { a, post, ctx };
  };
  // 1回目: 郵便屋さんが受けるダメージを測る(本体3回 → 1匹目のアレンの代わり)
  const probe = setup().ctx.events.filter(e => e.type === 'damage' && e.target === 'B0').map(e => e.amount);
  assert.equal(probe.length, 5);
  // 2回目: 1匹目のアレンをかばったところで倒れ、再配達の荷物で攻撃した側も倒れる
  const { a, post, ctx } = setup(probe[0] + probe[1] + probe[2] + 1);
  assert.equal(post.alive, false);
  assert.equal(a.alive, false);
  assert.deepEqual(ctx.events.filter(e => e.type === 'dogDamage'), []);
});

test('逆鱗モードに入るときの残り香は、生きている敵のマーキングだけ数える', () => {
  const st = createBattle([f('matsumura-ssr-dog')], [f('p1-sr'), f('p1-sr')]);
  const [m, b0, b1] = st.units;
  b0.marks = [{ owner: m.id, turns: 3 }];
  b1.marks = [{ owner: m.id, turns: 3 }, { owner: m.id, turns: 3 }];
  b1.alive = false; b1.hp = 0;
  const ctx = { state: st, events: [], rng: () => 0.5 };
  dogFaint(ctx, m, false);
  assert.deepEqual(ctx.events.filter(e => e.type === 'keepsake').map(e => e.count), [1]);
});
