import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { createBattle, getUnit } from '../src/battle/state.js';
import { applySkill } from '../src/battle/effects.js';
import { calcDamage } from '../src/battle/damage.js';
import { makeRng } from '../src/battle/rng.js';
import { CHARACTERS } from '../src/data/characters.js';
import { BALANCE } from '../src/data/balance.js';
import { validateData } from '../src/data/validate.js';
import { battle, fighter, unit } from './helpers.js';

// 継続ダメージまわりの調整(docs/superpowers/specs/2026-12-16-anti-dot-balance-design.md)
const mid = () => 0.5;
const ctxOf = (state, rng = mid) => ({ state, events: [], rng });
const tough = { stats: { hp: 99999 } };

test('半減: 毒・やけどだけ半分、重ねがけ不可、あとからの毒は元の強さ', () => {
  const s = battle(); const u = getUnit(s, 'A1');
  u.dots = [{ kind: 'poison', dmg: 50, turns: 3, from: 'B0' }, { kind: 'burn', dmg: 41, turns: 2, from: 'B0' }, { kind: 'shock', dmg: 30, turns: 3, from: 'B0' }];
  const sk = { name: '乾杯', kind: 'heal', target: 'allyAll', ratio: 0.1, mp: 0, soften: true };
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), sk, null);
  assert.deepEqual(u.dots.map(d => d.dmg), [25, 21, 30]);
  assert.ok(ctx.events.some(e => e.type === 'soften' && e.unit === 'A1'));
  assert.ok(!ctx.events.some(e => e.type === 'soften' && e.unit === 'A2'));   // 何もかかっていない味方には出さない
  u.dots.push({ kind: 'poison', dmg: 50, turns: 3, from: 'B0' });
  applySkill(ctxOf(s), getUnit(s, 'A0'), sk, null);
  assert.deepEqual(u.dots.map(d => d.dmg), [25, 21, 30, 25]);
});

test('発勁(pierce): 相手の防御を半分として計算する(2027-01-03 全部無視から変更)', () => {
  const a = unit({ stats: { atk: 100 } }), hard = unit({ id: 'B0', stats: { def: 300 } }), half = unit({ id: 'B0', stats: { def: 150 } });
  const r = () => 0.99;   // 会心なし・乱数幅いっぱい
  assert.equal(BALANCE.pierceDef, 0.5);
  assert.equal(calcDamage(a, hard, 130, r, { pierce: true }).amount, calcDamage(a, half, 130, r).amount);
  assert.ok(calcDamage(a, hard, 130, r, { pierce: true }).amount > calcDamage(a, hard, 130, r).amount);
  hard.mods = [{ stat: 'def', mult: 2, turns: 2 }];   // 強化した防御も半分
  const doubled = unit({ id: 'B0', stats: { def: 300 } });
  assert.equal(calcDamage(a, hard, 130, r, { pierce: true }).amount, calcDamage(a, doubled, 130, r).amount);
});

test('触媒: 継続ダメージをその場でもう1回、残りターンは減らない。無ければ何も起きない', () => {
  const s = battle(); const t = getUnit(s, 'B0'); const hp = t.hp;
  t.dots = [{ kind: 'poison', dmg: 50, turns: 3, from: 'A1' }, { kind: 'shock', dmg: 30, turns: 2, from: 'A1' }];
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), { name: '触媒', kind: 'catalyst', target: 'enemy', mp: 25 }, 'B0');
  assert.equal(t.hp, hp - 80);
  assert.deepEqual(t.dots.map(d => d.turns), [3, 2]);
  const c2 = ctxOf(s);
  applySkill(c2, getUnit(s, 'A0'), { name: '触媒', kind: 'catalyst', target: 'enemy', mp: 25 }, 'B1');
  assert.ok(c2.events.some(e => e.type === 'noEffect'));
});

test('劇薬(extendDots): 継続ダメージの残り +1', () => {
  const s = battle(); const t = getUnit(s, 'B0');
  t.dots = [{ kind: 'shock', dmg: 30, turns: 3, from: 'A0' }, { kind: 'poison', dmg: 20, turns: 1, from: 'A0' }];
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), { name: '劇薬', kind: 'extendDots', target: 'enemyAll', amount: 1, mp: 0 }, null);
  assert.deepEqual(t.dots.map(d => d.turns), [4, 2]);
  assert.ok(ctx.events.some(e => e.type === 'extend' && e.unit === 'B0'));
});

test('死ぬ気でかばう: 全体攻撃の味方の分をすべて受け、かばった分だけ ×1.2', () => {
  const s = battle([{ stats: { hp: 99999 } }, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.2; g.guardWide = true;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'B0'), { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0 }, null);
  const hits = ctx.events.filter(e => e.type === 'damage');
  assert.deepEqual(hits.map(e => e.target), ['A0', 'A0', 'A0']);
  assert.equal(ctx.events.filter(e => e.type === 'cover').length, 2);
  const own = hits[0].amount;   // 並びは味方の順(A0 自身の分が先)
  for (const e of hits.slice(1)) assert.ok(Math.abs(e.amount - own * 1.2) <= 1);
});

test('死ぬ気でかばう: 全体攻撃の追加効果もおがたに付く', () => {
  const s = battle([{ stats: { hp: 99999 } }, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.2; g.guardWide = true;
  const sk = { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0, also: [{ name: 'y', kind: 'poison', dot: 'shock', target: 'enemyAll', chance: 1, sure: true, mp: 0 }] };
  applySkill(ctxOf(s), getUnit(s, 'B0'), sk, null);
  assert.equal(g.dots.length, 3);
  assert.equal(getUnit(s, 'A1').dots.length + getUnit(s, 'A2').dots.length, 0);
});

test('死ぬ気でかばう: 構えたキャラが倒れたら、残りの分は元の相手が受ける', () => {
  const s = battle([{ stats: { hp: 1 } }, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.2; g.guardWide = true;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'B0'), { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0 }, null);
  assert.ok(ctx.events.some(e => e.type === 'damage' && e.target === 'A1'));
});

test('ふつうのかばう(wide なし)は全体攻撃をかばわない', () => {
  const s = battle([{}, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.3;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'B0'), { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0 }, null);
  assert.equal(ctx.events.filter(e => e.type === 'cover').length, 0);
});

test('予習済み: 開始時に味方全員の必殺ゲージ +20、相手は 0', () => {
  const t = createBattle([fighter({ charId: 'yamaguchi-sr' }), fighter({}), fighter({})], [fighter({}), fighter({}), fighter({})]);
  assert.deepEqual(t.units.filter(u => u.side === 'A').map(u => u.gauge), [20, 20, 20]);
  assert.deepEqual(t.units.filter(u => u.side === 'B').map(u => u.gauge), [0, 0, 0]);
});

test('乗り換え上手: ターンの始めに弱体か回復無効をランダムに1つ解く', () => {
  const s = battle();
  const u = getUnit(s, 'A0'); u.trait = 'transfer';
  u.mods = [{ stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'spd', mult: 0.8, turns: 2 }]; u.healBlock = 2;
  const cmds = { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  const r = resolveTurn(s, cmds, () => 0.99);   // 候補 [速さ×0.8, 回復無効] の後ろ = 回復無効
  const ev = r.events.find(e => e.type === 'trait' && e.trait === 'transfer');
  assert.equal(ev.removed, 'healBlock');
  const a0 = getUnit(r.state, 'A0');
  assert.ok(a0.mods.some(m => m.stat === 'atk'));   // 強化は解かない
  assert.ok(a0.mods.some(m => m.stat === 'spd'));
});

test('乗り換え上手: 解けるものが無ければ乱数を使わない', () => {
  const cmds = { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  const plain = battle(), withTrait = battle();
  getUnit(withTrait, 'A0').trait = 'transfer';
  const a = resolveTurn(plain, cmds, makeRng(7)), b = resolveTurn(withTrait, cmds, makeRng(7));
  assert.deepEqual(b.events.filter(e => e.type === 'damage').map(e => e.amount), a.events.filter(e => e.type === 'damage').map(e => e.amount));
});

test('カフェイン: 3回目で効果のあと中毒(回復無効2ターン)、数は0に戻る', () => {
  let s = battle([{ charId: 'nakata-ssr', stats: { hp: 99999, mp: 999 } }, tough, tough], [tough, tough, tough]);
  getUnit(s, 'A0').mp = 999;
  const cmds = { A0: { skill: 2, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  for (const n of [1, 2]) { s = resolveTurn(s, cmds, mid).state; assert.equal(getUnit(s, 'A0').caffeine, n); }
  const r = resolveTurn(s, cmds, mid);
  assert.ok(r.events.some(e => e.type === 'caffeine' && e.addicted));
  const i = r.events.findIndex(e => e.type === 'caffeine' && e.addicted), j = r.events.findIndex(e => e.type === 'status' && e.unit === 'B0');
  assert.ok(j < i, 'やけどが先、中毒が後');
  assert.equal(getUnit(r.state, 'A0').caffeine, 0);
  assert.equal(getUnit(r.state, 'A0').healBlock, 1);   // 2 を付けて、このターンの終わりに 1 減った
});

test('カフェイン: 中毒のあいだにカフェインチャージを使うと、数えずに中毒が1ターン延びる。切れたらまた数える', () => {
  let s = battle([{ charId: 'nakata-ssr', stats: { hp: 99999, mp: 999 } }, tough, tough], [tough, tough, tough]);
  getUnit(s, 'A0').mp = 999;
  const cmds = { A0: { skill: 2, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  for (let n = 0; n < 3; n++) s = resolveTurn(s, cmds, mid).state;
  assert.equal(getUnit(s, 'A0').healBlock, 1);
  for (let n = 0; n < 4; n++) {
    const r = resolveTurn(s, cmds, mid);
    assert.ok(r.events.some(e => e.type === 'caffeine' && e.extended));
    s = r.state;
    assert.equal(getUnit(s, 'A0').healBlock, 1);   // 1 延びて、ターンの終わりに 1 減る
    assert.equal(getUnit(s, 'A0').caffeine, 0);
  }
  const rest = { ...cmds, A0: { skill: 0, target: 'B0' } };
  s = resolveTurn(s, rest, mid).state;
  assert.equal(getUnit(s, 'A0').healBlock, 0);
  s = resolveTurn(s, cmds, mid).state;
  assert.equal(getUnit(s, 'A0').caffeine, 1);
  assert.equal(getUnit(s, 'A0').addicted, false);
});

test('データ: 調整後の技と特性', () => {
  const C = CHARACTERS;
  assert.deepEqual([C['matsumura-ssr'].skills[1].name, C['matsumura-ssr'].skills[1].power, C['matsumura-ssr'].skills[1].mp, C['matsumura-ssr'].skills[1].pierce], ['発勁', 130, 15, true]);
  assert.equal(C['matsumura-ssr'].skills[2].soften, true);
  assert.ok(!C['matsumura-ssr'].skills[2].cure);
  assert.deepEqual([C['ogata-ssr'].skills[1].name, C['ogata-ssr'].skills[1].takeMult, C['ogata-ssr'].skills[1].wide, C['ogata-ssr'].skills[1].mp], ['死ぬ気でかばう', 1.2, true, 10]);
  assert.ok(C['ogata-ssr'].skills[3].also.some(a => a.dot === 'devour' && a.sure && a.turns === 1 && a.target === 'enemyAll'));
  for (const r of ['sr', 'ssr']) { assert.equal(C['yamaguchi-' + r].trait, 'prepared'); assert.equal(C['usukura-' + r].trait, 'transfer'); }
  assert.equal(C['yamaguchi-ssr'].skills[3].also.find(a => a.kind === 'healBlock').turns, 2);
  assert.equal(C['yamaguchi-sr'].skills[3].combo.also[0].name, 'ノート共有');
  assert.deepEqual([C['usukura-ssr'].skills[2].kind, C['usukura-ssr'].skills[2].mp], ['catalyst', 25]);
  assert.equal(C['usukura-ssr'].skills[3].combo.also[0].target, 'enemyAll');
  assert.equal(C['usukura-sr'].skills[3].combo.also[0].target, 'enemy');
  assert.equal(C['nakata-ssr'].skills[2].caffeine, true);
  assert.deepEqual(validateData(CHARACTERS), []);
});

