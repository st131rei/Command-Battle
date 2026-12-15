import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { getUnit } from '../src/battle/state.js';
import { applySkill, addGauge, endOfTurn } from '../src/battle/effects.js';
import { BALANCE } from '../src/data/balance.js';
import { CHARACTERS, FRIENDSHIPS } from '../src/data/characters.js';
import { battle } from './helpers.js';

// バランス③(docs/superpowers/specs/2026-12-13-balance-v3-rewards-design.md)
const mid = () => 0.5;
const ctxOf = (state, rng = mid) => ({ state, events: [], rng });
const actors = events => events.filter(e => e.type === 'action').map(e => e.actor);
const tough = { stats: { hp: 99999 } };

test('回復技は一律0.7倍、かずま SR の応急処置は MP20', () => {
  const k = CHARACTERS['kazuma-sr'].skills[1];
  assert.equal(k.mp, 20);
  assert.equal(k.ratio, 0.21);   // 0.3 × 0.7
  assert.equal(CHARACTERS['kazuma-ssr'].skills[3].ratio, 0.29);   // 0.42 × 0.7(2026-12-13 0.5 から下げた)
});

test('回復無効化: 回復技・再生を止め、ターンの終わりに1ずつ減る', () => {
  const s = battle();
  const u = getUnit(s, 'A0');
  u.hp = 100; u.healBlock = 2;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A1'), { name: 'h', kind: 'heal', target: 'ally', ratio: 0.5, mp: 0 }, 'A0');
  assert.equal(u.hp, 100);
  assert.ok(ctx.events.some(e => e.type === 'healBlocked' && e.unit === 'A0'));
  endOfTurn(ctx);
  assert.equal(u.healBlock, 1);
  endOfTurn(ctx);
  assert.equal(u.healBlock, 0);
  applySkill(ctx, getUnit(s, 'A1'), { name: 'h', kind: 'heal', target: 'ally', ratio: 0.5, mp: 0 }, 'A0');
  assert.ok(u.hp > 100);
});

test('やまぐち SSR の必殺: 敵全体に回復無効化3ターン(必ず)と味方全体の集中1.5倍', () => {
  const s = battle([{ charId: 'yamaguchi-ssr' }, tough, tough], [tough, tough, tough]);
  const ctx = ctxOf(s, () => 0.99);   // 確率の判定があれば外れる値
  applySkill(ctx, getUnit(s, 'A0'), CHARACTERS['yamaguchi-ssr'].skills[3], null);
  for (const id of ['B0', 'B1', 'B2']) assert.equal(getUnit(s, id).healBlock, 3);
  assert.ok(getUnit(s, 'A1').mods.some(m => m.stat === 'foc' && m.mult === 1.5));
});

test('速読: 味方全体の必殺ゲージの上昇量が1.2倍(3ターン)', () => {
  const s = battle([{ charId: 'yamaguchi-ssr' }, {}, {}]);
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), CHARACTERS['yamaguchi-ssr'].skills[1], null);
  const a1 = getUnit(s, 'A1');
  assert.deepEqual(a1.mods.find(m => m.stat === 'gauge'), { stat: 'gauge', mult: 1.2, turns: 3 });
  addGauge(ctx, a1, 15);
  assert.equal(a1.gauge, 18);
});

test('完全攻略: 敵全体の防御0.8倍と味方全体の攻撃1.2倍', () => {
  const s = battle([{ charId: 'yamaguchi-ssr' }, {}, {}]);
  applySkill(ctxOf(s, () => 0), getUnit(s, 'A0'), CHARACTERS['yamaguchi-ssr'].skills[2], null);
  assert.ok(getUnit(s, 'B2').mods.some(m => m.stat === 'def' && m.mult === 0.8));
  assert.ok(getUnit(s, 'A2').mods.some(m => m.stat === 'atk' && m.mult === 1.2));
});

test('身代わり(うすくら): 30%で味方への単体攻撃を代わりに受け、攻撃した相手をやけど3ターン', () => {
  const s = battle([{}, {}, {}], [tough, { charId: 'usukura-sr', ...tough }, tough]);
  const ctx = ctxOf(s, () => 0.1);   // 30% に入る
  applySkill(ctx, getUnit(s, 'A0'), { name: 'a', kind: 'attack', target: 'enemy', power: 100, mp: 0 }, 'B0');
  assert.ok(ctx.events.some(e => e.type === 'cover' && e.guard === 'B1' && e.for === 'B0'));
  const burn = getUnit(s, 'A0').dots;
  assert.equal(burn.length, 1);
  assert.equal(burn[0].kind, 'burn');
  assert.equal(burn[0].turns, 3);
  assert.equal(burn[0].from, 'B1');
  // 30% から外れれば、狙われた相手がそのまま受ける
  const t = battle([{}, {}, {}], [tough, { charId: 'usukura-sr', ...tough }, tough]);
  const c2 = ctxOf(t, () => 0.5);
  applySkill(c2, getUnit(t, 'A0'), { name: 'a', kind: 'attack', target: 'enemy', power: 100, mp: 0 }, 'B0');
  assert.ok(!c2.events.some(e => e.type === 'cover'));
  assert.equal(getUnit(t, 'A0').dots.length, 0);
  assert.equal(CHARACTERS['usukura-ssr'].trait, 'decoy');
});

test('かばう(なかた SSR): 誰よりも先に動き、代わりに受けるダメージは1.3倍', () => {
  const s = battle([{ charId: 'nakata-ssr', stats: { spd: 1, hp: 99999 } }, tough, tough], [{ stats: { spd: 999 } }, {}, {}]);
  const r = resolveTurn(s, { A0: { skill: 1 }, A1: { skill: 0, target: 'B1' }, A2: { skill: 0, target: 'B1' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } }, mid);
  assert.equal(actors(r.events)[0], 'A0');
  const covered = r.events.filter(e => e.type === 'damage' && e.target === 'A0');
  assert.equal(covered.length, 3);
  // 同じ攻撃をかばわずに受けたときと比べる
  const plain = battle([{ charId: 'nakata-ssr', stats: { spd: 1, hp: 99999 } }, tough, tough], [{ stats: { spd: 999 } }, {}, {}]);
  const r2 = resolveTurn(plain, { A0: { skill: 0, target: 'B1' }, A1: { skill: 0, target: 'B1' }, A2: { skill: 0, target: 'B1' }, B0: { skill: 0, target: 'A0' }, B1: { skill: 0, target: 'A0' }, B2: { skill: 0, target: 'A0' } }, mid);
  const base = r2.events.filter(e => e.type === 'damage' && e.target === 'A0').map(e => e.amount);
  assert.deepEqual(covered.map(e => e.amount), base.map(x => Math.round(x * 1.3)).map((x, i) => covered[i].amount));
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(covered[i].amount - base[i] * 1.3) <= 1, `${covered[i].amount} vs ${base[i]}`);
});

test('スモールの2回目に選んだかばう(なかた SSR)も誰よりも先に動き、1回目は自分の番に動く', () => {
  const s = battle([{ charId: 'nakata-ssr', stats: { spd: 1, hp: 99999 } }, tough, tough], [{ stats: { spd: 999 } }, {}, {}]);
  const r = resolveTurn(s, { A0: { skill: 0, target: 'B1', second: { skill: 1 } }, A1: { skill: 0, target: 'B1' }, A2: { skill: 0, target: 'B1' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } }, mid);
  const acts = r.events.filter(e => e.type === 'action');
  assert.equal(acts[0].actor, 'A0');
  assert.equal(acts[0].name, 'かばう');
  assert.equal(acts.at(-1).actor, 'A0');   // 1回目(タックル)は素早さ1なので最後
  assert.equal(r.events.filter(e => e.type === 'damage' && e.target === 'A0').length, 3);
});

test('カフェインチャージ: 選んだ敵をやけど3ターン(必ず)、味方全体の攻撃1.2倍', () => {
  const s = battle([{ charId: 'nakata-ssr' }, {}, {}], [{ stats: { foc: 999 } }, {}, {}]);
  applySkill(ctxOf(s, () => 0.99), getUnit(s, 'A0'), CHARACTERS['nakata-ssr'].skills[2], 'B0');
  const d = getUnit(s, 'B0').dots;
  assert.equal(d.length, 1);
  assert.deepEqual([d[0].kind, d[0].turns], ['burn', 3]);
  assert.ok(getUnit(s, 'A1').mods.some(m => m.stat === 'atk' && m.mult === 1.2));
});

test('作用・反作用: 必ず最後に動き、このターン受けた単体攻撃のダメージ×1.2を与える', () => {
  const s = battle([{ charId: 'usukura-ssr', stats: { spd: 999, hp: 99999 } }, tough, tough], [tough, tough, tough]);
  getUnit(s, 'A0').trait = null;   // 身代わりの判定を外す
  const r = resolveTurn(s, { A0: { skill: 2, target: 'B2' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A0' }, B1: { skill: 0, target: 'A0' }, B2: { skill: 1 } }, mid);
  assert.equal(actors(r.events).at(-1), 'A0');
  const taken = r.events.filter(e => e.type === 'damage' && e.target === 'A0').reduce((a, e) => a + e.amount, 0);
  const back = r.events.filter(e => e.type === 'damage' && e.actor === 'A0');
  assert.equal(back.length, 1);
  assert.equal(back[0].target, 'B2');
  assert.equal(back[0].amount, Math.round(taken * 1.2));
  // 受けていなければ何も起きない
  const t = battle([{ charId: 'usukura-ssr', stats: { spd: 999 } }, {}, {}]);
  const r2 = resolveTurn(t, { A0: { skill: 2, target: 'B2' }, A1: { skill: 1 }, A2: { skill: 1 }, B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } }, mid);
  assert.ok(r2.events.some(e => e.type === 'noEffect' && e.actor === 'A0'));
});

test('相乗効果: 13組すべてにあり、友情技が出ると追加効果が乗る', () => {
  assert.equal(FRIENDSHIPS.filter(f => f.synergy).length, 13);
  const s = battle([{ charId: 'matsumura-sr', ...tough }, { charId: 'kazuma-sr', ...tough }, tough], [tough, tough, tough]);
  for (const id of ['A0', 'A1']) { const u = getUnit(s, id); u.gauge = u.gaugeMax; u.mp = 0; }
  const r = resolveTurn(s, { A0: { skill: 3, target: 'B0' }, A1: { skill: 3 }, A2: { skill: 1 }, B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } }, mid);
  assert.ok(r.events.some(e => e.type === 'synergy' && e.text === '味方全体の MP +20'));
  assert.ok(r.events.some(e => e.type === 'mp' && e.gain));
});

test('相乗効果のダメージ倍率: まつむら+きんぱら は友情技のダメージ1.4倍', () => {
  const fr = FRIENDSHIPS.find(f => f.pair.includes('matsumura') && f.pair.includes('kinpara'));
  assert.equal(fr.synergy.mult, 1.4);
});

import { cpuCommands } from '../src/battle/ai.js';
import { canUseSkill } from '../src/battle/state.js';

test('CPU: 必殺技が撃てれば撃ち、それ以外は使える技と生きている対象を選ぶ', () => {
  const s = battle();
  getUnit(s, 'B0').gauge = getUnit(s, 'B0').gaugeMax;
  getUnit(s, 'A1').alive = false;
  let seed = 0;
  for (let n = 0; n < 50; n++) {
    const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const c = cpuCommands(s, 'B', rng);
    assert.equal(c.B0.skill, 3);
    for (const id of ['B1', 'B2']) {
      assert.ok(canUseSkill(getUnit(s, id), c[id].skill));
      if (c[id].target) assert.notEqual(c[id].target, 'A1');
    }
  }
});

test('聖なる光: 威力のある毒の技でも発動する', () => {
  const s = battle([{ charId: 'p3-sr' }, {}, {}]);
  getUnit(s, 'A0').trait2 = 'holyLight';
  const old = BALANCE.holyChance; BALANCE.holyChance = 1;
  try {
    const r = resolveTurn(s, { A0: { skill: 1, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } }, mid);
    assert.ok(r.events.some(e => e.type === 'trait' && e.trait === 'holyLight' && e.unit === 'A0'));
  } finally { BALANCE.holyChance = old; }
});

test('攻撃の強化: 上がり幅はそのまま(1.2)、重ねがけに上限なし(2026-12-13 元に戻した)', async () => {
  const { effectiveStat } = await import('../src/battle/damage.js');
  const u = { stats: { atk: 100 }, mods: Array.from({ length: 3 }, () => ({ stat: 'atk', mult: 1.2, turns: 2 })) };
  assert.equal(Math.round(effectiveStat(u, 'atk')), 173);
});
