// かずま SSR〈バースデードクター〉(2027-01-03): 被ダメ軽減・回診・連携ボーナス
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { BALANCE } from '../src/data/balance.js';
import { validateData } from '../src/data/validate.js';
import { createBattle } from '../src/battle/state.js';
import { resolveTurn } from '../src/battle/turn.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';
import { calcDamage, damageTaken, isBuff, isDebuff } from '../src/battle/damage.js';
import { describeSkill, skillSummary, traitInfo } from '../src/ui/describe.js';
import { iconsOf } from '../src/ui/timeline.js';
import { stateLines } from '../src/ui/battle-detail.js';
import { unit } from './helpers.js';

const K = CHARACTERS['kazuma-ssr-bd'];
const f = id => ({ charId: id, stats: CHARACTERS[id].base });
const rng = () => 0.5;
const ctxOf = s => ({ state: s, events: [], rng });

test('かずま〈バースデードクター〉: データが正しく、特性は回診と MP回復+', () => {
  assert.deepEqual(validateData({ 'kazuma-ssr-bd': K }), []);
  assert.deepEqual([K.friend, K.rank, K.variant, K.limited, K.trait, K.trait2, K.voice], ['kazuma', 'SSR', 'バースデードクター', 'bd', 'rounds', 'mpRegen', 'kazuma']);
  assert.ok(K.skills.every(s => s.kind !== 'heal' && !(s.also || []).some(a => a.kind === 'heal')));
});

test('被ダメ軽減は 1 より大きい倍率にできない', () => {
  const bad = { ...K, skills: [K.skills[0], { ...K.skills[1], also: [{ ...K.skills[1].also[0], mult: 1.2 }] }, K.skills[2], K.skills[3]] };
  assert.ok(validateData({ 'kazuma-ssr-bd': bad }).some(e => e.includes('被ダメ軽減')));
});

test('被ダメ軽減: 攻撃・発勁・継続ダメージのダメージに掛かる', () => {
  const a = unit({ stats: { atk: 100 } });
  const plain = unit({ id: 'B0' }), cut = unit({ id: 'B0', mods: [{ stat: 'cut', mult: 0.85, turns: 2 }] });
  const r = () => 0.99;
  assert.equal(damageTaken(cut), 0.85);
  for (const pierce of [false, true]) {
    const p = calcDamage(a, plain, 200, r, { pierce }).amount, c = calcDamage(a, cut, 200, r, { pierce }).amount;
    assert.ok(Math.abs(c - p * 0.85) <= 1, `${c} ≒ ${p}×0.85`);
  }
  // 継続ダメージ
  const s = createBattle([f('p2-sr'), f('p2-sr'), f('p2-sr')], [f('p2-sr'), f('p2-sr'), f('p2-sr')]);
  const [u, v] = s.units;
  u.dots = [{ kind: 'bruise', dmg: 100, turns: 2, from: 'B0' }];
  v.dots = [{ kind: 'bruise', dmg: 100, turns: 2, from: 'B0' }];
  v.mods = [{ stat: 'cut', mult: 0.85, turns: 2 }];
  const hu = u.hp, hv = v.hp;
  endOfTurn(ctxOf(s));
  assert.equal(hu - u.hp, 100);
  assert.equal(hv - v.hp, 85);
});

test('被ダメ軽減は強化: 強化解除で消え、受取拒否では移らない', () => {
  const m = { stat: 'cut', mult: 0.85, turns: 2 };
  assert.ok(isBuff(m) && !isDebuff(m));
  const s = createBattle([f('naoto-ssr-bd'), f('nakata-ssr'), f('ogata-ssr')], [f('kazuma-ssr-bd'), f('nakata-ssr'), f('ogata-ssr')]);
  const t = s.units[3];
  t.mods = [{ ...m }];
  applySkill(ctxOf(s), s.units[0], { name: '強化解除', kind: 'dispel', target: 'enemy', mp: 0 }, t.id);
  assert.deepEqual(t.mods, []);
  t.mods = [{ ...m }];
  applySkill(ctxOf(s), s.units[0], CHARACTERS['naoto-ssr-bd'].skills[2], t.id);   // プレゼント: 奪う
  assert.deepEqual(t.mods, []);
  assert.ok(s.units[0].mods.some(x => x.stat === 'cut' && x.mult === 0.85));
  // 受取拒否: 弱体は移るが、被ダメ軽減は自分に残る
  const me = s.units[0], foe = s.units[3];
  me.mods = [{ ...m }, { stat: 'atk', mult: 0.8, turns: 2 }];
  foe.mods = [];
  applySkill(ctxOf(s), me, { name: '受取拒否', kind: 'refuse', target: 'enemy', mp: 0, ratio: 0.5 }, foe.id);
  assert.deepEqual(me.mods, [m]);
  assert.deepEqual(foe.mods, [{ stat: 'atk', mult: 0.8, turns: 2 }]);
});

test('被ダメ軽減は重ならない: 強い倍率・長い残りターンの1つにまとまる', () => {
  const s = createBattle([f('kazuma-ssr-bd'), f('p2-sr'), f('p2-sr')], [f('p2-sr'), f('p2-sr'), f('p2-sr')]);
  const t = s.units[1], ctx = ctxOf(s);
  const giv = K.skills[1];
  applySkill(ctx, s.units[0], giv, t.id);
  t.mods = t.mods.map(x => ({ ...x, turns: 1 }));
  applySkill(ctx, s.units[0], giv, t.id);
  assert.deepEqual(t.mods.filter(x => x.stat === 'cut'), [{ stat: 'cut', mult: 0.7, turns: 3 }]);
  // 連携の ×0.8(2ターン)が後から来ても、強いギプスの ×0.7 のまま。残りターンは長いほう
  applySkill(ctx, s.units[0], { name: 'x', kind: 'buff', target: 'ally', stat: 'cut', mult: 0.8, turns: 5, mp: 0 }, t.id);
  assert.deepEqual(t.mods.filter(x => x.stat === 'cut'), [{ stat: 'cut', mult: 0.7, turns: 5 }]);
  assert.equal(damageTaken(t), 0.7);
  const ev = ctx.events.filter(e => e.type === 'mod' && e.stat === 'cut').at(-1);
  assert.deepEqual([ev.mult, ev.turns], [0.7, 5]);
});

test('被ダメ軽減の下限: 祝福と合わせても 0.5 倍より下がらない', () => {
  assert.equal(BALANCE.cutFloor, 0.5);
  assert.ok(Math.abs(damageTaken(unit({ trait: 'blessing', mods: [{ stat: 'cut', mult: 0.7, turns: 2 }] })) - 0.56) < 1e-9);
  assert.equal(damageTaken(unit({ trait: 'blessing', mods: [{ stat: 'cut', mult: 0.5, turns: 2 }] })), 0.5);
  assert.equal(damageTaken(unit({ mods: [{ stat: 'cut', mult: 0.3, turns: 2 }, { stat: 'cut', mult: 0.9, turns: 2 }] })), 0.5);
  assert.equal(damageTaken(unit({ trait: 'blessing' })), BALANCE.blessingTake);
});

test('ギプス: 味方1体の防御×1.3と被ダメ×0.7。回復はしない', () => {
  const s = createBattle([f('kazuma-ssr-bd'), f('p2-sr'), f('p2-sr')], [f('p2-sr'), f('p2-sr'), f('p2-sr')]);
  const t = s.units[1]; t.hp = 100;
  applySkill(ctxOf(s), s.units[0], K.skills[1], t.id);
  assert.deepEqual(t.mods.map(m => [m.stat, m.mult, m.turns]), [['def', 1.3, 3], ['cut', 0.7, 3]]);
  assert.equal(t.hp, 100);
  assert.equal(describeSkill(K.skills[1]), '味方1体の防御を1.3倍にする(3ターン)。味方1体の受けるダメージを0.7倍にする(3ターン)');
  assert.equal(skillSummary(K.skills[1].also[0]), '味方1体・被ダメ×0.7');
  // 表示: 札の丸と長押しの状態
  assert.ok(iconsOf(t).some(i => i.label === '被' && i.cls === 'up' && i.arrow.startsWith('▼')));
  assert.ok(stateLines(t).includes('被ダメ×0.7 あと3ターン'));
});

test('回診: ターンの終わりに、HP の割合が一番低い味方をその味方の最大HP の5%回復', () => {
  const s = createBattle([f('kazuma-ssr-bd'), f('p2-sr'), f('p2-sr')], [f('p2-sr'), f('p2-sr'), f('p2-sr')]);
  const [k, a, b] = s.units;
  a.hp = Math.round(a.stats.hp * 0.5); b.hp = Math.round(b.stats.hp * 0.3);
  const ha = a.hp, hb = b.hp, hk = k.hp;
  endOfTurn(ctxOf(s));
  assert.equal(BALANCE.roundsRatio, 0.05);
  assert.equal(b.hp - hb, Math.round(b.stats.hp * 0.05));
  assert.equal(a.hp, ha);
  assert.equal(k.hp, hk);
  // 敵は回復しない。全員満タンなら何もしない
  const full = createBattle([f('kazuma-ssr-bd'), f('p2-sr'), f('p2-sr')], [f('p2-sr'), f('p2-sr'), f('p2-sr')]);
  full.units[3].hp = 10;
  const ctx = ctxOf(full);
  endOfTurn(ctx);
  assert.ok(!ctx.events.some(e => e.type === 'heal'));
  assert.equal(traitInfo('rounds').name, '回診');
  // 回復無効の味方は飛ばして、次に HP の割合が低い味方を回復する。回復できる味方がいなければ何も出さない
  const blk = createBattle([f('kazuma-ssr-bd'), f('p2-sr'), f('p2-sr')], [f('p2-sr'), f('p2-sr'), f('p2-sr')]);
  const [, x, y] = blk.units;
  x.hp = Math.round(x.stats.hp * 0.5); y.hp = Math.round(y.stats.hp * 0.3); y.healBlock = 2;
  const hx = x.hp, c2 = ctxOf(blk);
  endOfTurn(c2);
  assert.equal(x.hp - hx, Math.round(x.stats.hp * 0.05));
  assert.ok(!c2.events.some(e => e.type === 'healBlocked'));
  x.hp = Math.round(x.stats.hp * 0.5); x.healBlock = 2; y.healBlock = 2;
  const c3 = ctxOf(blk);
  endOfTurn(c3);
  assert.ok(!c3.events.some(e => (e.type === 'heal' || e.type === 'healBlocked') && [x.id, y.id].includes(e.unit)));
});

test('ドクターストップ: 敵全体の攻撃×0.75(3ターン・必ず)と MP−15。連携で味方全体の被ダメ×0.8', () => {
  const s = createBattle([f('kazuma-ssr-bd'), f('p2-sr'), f('p2-sr')], [f('p2-sr'), f('p2-sr'), f('p2-sr')]);
  s.units[0].gauge = s.units[0].gaugeMax;
  s.units[1].gauge = s.units[1].gaugeMax;
  for (const u of s.units.slice(3)) u.mp = 30;
  const r = resolveTurn(s, { A0: { skill: 3 }, A1: { skill: 3 } }, rng);
  const foes = r.state.units.filter(u => u.side === 'B');
  assert.ok(foes.every(u => u.mods.some(m => m.stat === 'atk' && m.mult === 0.75 && m.turns === 2)));   // ターンの終わりに 3 → 2
  const drained = r.events.filter(e => e.type === 'mpDrain' || (e.type === 'mp' && foes.some(x => x.id === e.unit)));
  assert.ok(drained.length > 0);
  assert.ok(r.state.units.filter(u => u.side === 'A' && u.alive).every(u => u.mods.some(m => m.stat === 'cut' && m.mult === 0.8)));
  assert.equal(K.skills[3].combo.text, '味方全体の被ダメ ×0.8');
});
