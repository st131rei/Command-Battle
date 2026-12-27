import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, skillsOf, canUseSkill } from '../src/battle/state.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';
import { calcDamage, effectiveStat, damageTaken } from '../src/battle/damage.js';
const makeRngFixed = () => () => 0.5;
import { resolveTurn } from '../src/battle/turn.js';
import { BALANCE } from '../src/data/balance.js';
import { resolveTarget } from '../src/battle/commands.js';

const trainer = { charId: 'matsumura-ssr-dog', stats: { hp: 540, mp: 30, atk: 120, def: 95, spd: 95, foc: 60 } };
const foe = { charId: 'p1-sr', stats: { ...trainer.stats, hp: 5000 } };
const attack = { kind: 'attack', target: 'enemy', power: 100 };
const mate = { charId: 'p1-sr', stats: { ...trainer.stats } };
function setup(right = [foe]) {
  const state = createBattle([trainer], right);
  const [a, b] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  const events = type => ctx.events.filter(e => e.type === type);
  const use = (i, opts) => applySkill(ctx, a, skillsOf(a)[i], b.id, opts);
  return { a, b, ctx, events, use };
}

test('アレンの初期HPと通常キャラの状態', () => {
  const { a, b } = setup();
  assert.deepEqual(a.dog, { hp: 324, max: 324, alive: true });
  for (const k of ['dog', 'stay', 'rage', 'marks']) assert.ok(!(k in b));
});

test('全体攻撃の本体だけがアレンに当たり、撃破だけゲージが増える', () => {
  const { a, b, ctx, events } = setup();
  const all = { ...attack, target: 'enemyAll', also: [{ kind: 'poison', target: 'enemyAll', sure: true }] };
  applySkill(ctx, b, all);
  assert.equal(events('dogDamage').length, 1);
  assert.equal(a.dog.dots, undefined);
  assert.equal(events('gauge').length, 1);
  a.dog.hp = 1;
  applySkill(ctx, b, all);
  assert.equal(b.gauge, 15);
  assert.equal(a.dog.alive, false);
});

test('全体回復だけアレンにも効き、持ち主の回復無効は無関係', () => {
  const { a, ctx } = setup();
  a.healBlock = 2;
  a.dog.hp = 1;
  for (const target of ['ally', 'allyAll']) {
    applySkill(ctx, a, { kind: 'heal', target, ratio: 0.5 }, a.id);
    assert.equal(a.dog.hp, target === 'ally' ? 1 : 163);
  }
});

test('忠犬: まつむらが先に倒れたら、代わりにアレンが戦闘不能になり、まつむらが30%で復活して逆鱗(2026-12-26)', () => {
  const { a, b, ctx, events } = setup();
  const kill = () => applySkill(ctx, b, { ...attack, power: 9999 }, a.id);
  kill();
  assert.ok(a.alive);
  assert.equal(a.dog.alive, false);
  assert.equal(events('dogFaint')[0].follow, false);
  assert.equal(a.rage, true);
  assert.equal(a.hp, Math.round(162 * BALANCE.dog.rageStat));
  const order = ctx.events.filter(e => ['trait', 'dogFaint', 'rage'].includes(e.type)).map(e => e.type);
  assert.deepEqual(order, ['trait', 'dogFaint', 'rage']);
  kill();
  assert.equal(a.alive, false);
});

test('アレンが倒れていると忠犬は発動しない', () => {
  const { a, b, ctx } = setup();
  a.dog.alive = false;
  a.hp = 1;
  applySkill(ctx, b, attack, a.id);
  assert.equal(a.alive, false);
});

test('印は独立に期限切れ。付けた攻撃では以前の印だけ追撃', () => {
  const { a, b, ctx, use, events } = setup();
  use(0);
  endOfTurn(ctx);
  use(0);
  assert.deepEqual(b.marks.map(m => m.turns), [2, 3]);   // マーキングは3ターン(2026-12-26)
  assert.equal(events('chase').length, 1);
  applySkill(ctx, a, attack, b.id);
  assert.equal(events('chase').length, 3);
  for (let k = 0; k < 2; k++) endOfTurn(ctx);
  assert.equal(b.marks.length, 1);
  endOfTurn(ctx);
  assert.equal(b.marks.length, 0);
});

test('追加・反撃・相手の印では追撃なし', () => {
  const { a, b, ctx, use, events } = setup([foe, trainer]);
  use(0);
  for (const key of ['isExtra', 'isCounter']) applySkill(ctx, a, attack, b.id, { [key]: true });
  b.marks[0].owner = 'B1';
  applySkill(ctx, a, attack, b.id);
  assert.equal(events('chase').length, 0);
});

test('聖なる光の2回目(再攻撃)でも追撃する', () => {
  const { a, b, ctx, use, events } = setup([foe, trainer]);
  use(0);
  applySkill(ctx, a, attack, b.id, { isRepeat: true });
  assert.equal(events('chase').length, 1);
});

test('まての倍率だけ追撃に乗り、3回で上限', () => {
  const { a, b, ctx, use, events } = setup();
  for (let k = 0; k < 2; k++) { use(1); endOfTurn(ctx); endOfTurn(ctx); }
  use(0);   // マーキングは3ターンなので、まてのあとに付ける
  use(0, { mult: 1.5 });
  assert.equal(events('damage').at(-1).amount, calcDamage(a, b, BALANCE.dog.chasePower, ctx.rng, { mult: 1.69 }).amount);   // 追撃は威力 chasePower(2026-12-28 80→60)
});

test('まての次のターンだけ技2が取ってこい!、3回重ねたら取ってこい!だけ', () => {
  const { a, ctx, use } = setup();
  const slot = () => skillsOf(a)[1].name;
  assert.equal(slot(), 'まて');
  use(1); endOfTurn(ctx);
  assert.equal(slot(), '取ってこい!');
  endOfTurn(ctx);
  assert.equal(slot(), 'まて');
  use(1); endOfTurn(ctx); endOfTurn(ctx);
  use(1); endOfTurn(ctx); endOfTurn(ctx);
  assert.equal(a.stay, 3);
  assert.equal(slot(), '取ってこい!');
  assert.equal(skillsOf(a)[1].mp, 20);
});

test('取ってこい!: 先にマーキングを付け、まつむらの威力150の1ヒット。付けたマーキングでも追撃(2026-12-26)', () => {
  const { a, b, ctx, use, events } = setup();
  use(1); endOfTurn(ctx);
  ctx.events.length = 0;
  use(1);
  assert.deepEqual(ctx.events.filter(e => ['mark', 'damage', 'chase'].includes(e.type)).map(e => e.type), ['mark', 'damage', 'chase', 'damage']);
  assert.equal(events('damage')[0].amount, calcDamage(a, b, 150, ctx.rng).amount);
  assert.equal(events('fetch').length, 0);
  assert.deepEqual(b.marks.map(m => m.turns), [3]);
});

test('追撃で倒したら中断し、持ち主に撃破ゲージ', () => {
  const { a, b, ctx, use, events } = setup();
  use(0);
  use(0);
  b.hp = 2;
  applySkill(ctx, a, { ...attack, power: 1 }, b.id);
  assert.equal(events('chase').length, 2);
  assert.equal(a.gauge, 15);
});

test('遠吠えのMP減少は確定、弱体は確率', () => {
  const { b, ctx, use } = setup([foe, foe]);
  b.mp = 3;
  ctx.rng = () => 0.99;
  use(2);
  assert.deepEqual(ctx.state.units.slice(1).map(t => t.mp), [0, 5]);
  assert.equal(b.mods.length, 0);
  ctx.rng = () => 0;
  use(2);
  assert.equal(b.mods[0].mult, 0.7);
});

test('ゴールデンタイム: アレンの3ヒットのあと、敵ごとにマーキングの数だけまとめて追撃(必殺技の中で付いた分も)', () => {
  const { ctx, use, events } = setup([foe, foe]);
  ctx.rng = () => 0;
  use(3, { ult: true });
  assert.equal(events('mark').length, 6);
  assert.equal(events('chase').length, 6);
  assert.equal(events('damage').length, 12);
  const firstChase = ctx.events.findIndex(e => e.type === 'chase');
  assert.ok(ctx.events.slice(0, firstChase).filter(e => e.type === 'damage').length === 6);
});

test('ゴールデンタイム: 1ヒットごとに全員へのダメージのあとで、会心の敵にマーキング(2026-12-26)', () => {
  const { ctx, use } = setup([foe, foe]);
  ctx.rng = () => 0;
  use(3, { ult: true });
  const seq = ctx.events.filter(e => ['damage', 'mark'].includes(e.type)).slice(0, 4).map(e => e.type + ':' + (e.target ?? e.unit));
  assert.deepEqual(seq, ['damage:B0', 'damage:B1', 'mark:B0', 'mark:B1']);
});

test('ほかの味方の必殺技も当て終わってからまとめて印の数だけ。必殺技でなければヒットごとに印の数だけ', () => {
  const state = createBattle([trainer, mate], [foe]);
  const [a, ally, b] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  b.marks = [{ owner: a.id, turns: 5 }, { owner: a.id, turns: 5 }];
  const multi = { ...attack, hits: 3 };
  applySkill(ctx, ally, multi, b.id, { ult: true });
  assert.deepEqual(ctx.events.filter(e => ['damage', 'chase'].includes(e.type)).map(e => e.type),
    ['damage', 'damage', 'damage', 'chase', 'damage', 'chase', 'damage']);
  applySkill(ctx, ally, multi, b.id);
  assert.equal(ctx.events.filter(e => e.type === 'chase').length, 8);
});

test('全体攻撃は全員に当ててから、まとめて追撃', () => {
  const state = createBattle([trainer, mate], [foe, foe]);
  const [a, ally, b0, b1] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  for (const t of [b0, b1]) t.marks = [{ owner: a.id, turns: 5 }];
  applySkill(ctx, ally, { ...attack, target: 'enemyAll' });
  // 追撃も敵全員に同時に(2026-12-26): 追撃の知らせを全員ぶん出してから、ダメージをまとめて
  assert.deepEqual(ctx.events.filter(e => ['damage', 'chase'].includes(e.type)).map(e => e.type + ':' + (e.target ?? '')),
    ['damage:B0', 'damage:B1', 'chase:B0', 'chase:B1', 'damage:B0', 'damage:B1']);
});

test('追撃の同時: マーキングが2つの敵には、1回目を全員に入れてから2回目', () => {
  const state = createBattle([trainer, mate], [foe, foe]);
  const [a, ally, b0, b1] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  b0.marks = [{ owner: a.id, turns: 3 }, { owner: a.id, turns: 3 }];
  b1.marks = [{ owner: a.id, turns: 3 }];
  applySkill(ctx, ally, { ...attack, target: 'enemyAll' });
  assert.deepEqual(ctx.events.filter(e => ['damage', 'chase'].includes(e.type)).map(e => e.type + ':' + e.target),
    ['damage:B0', 'damage:B1', 'chase:B0', 'chase:B1', 'damage:B0', 'damage:B1', 'chase:B0', 'damage:B0']);
});

test('ターンの中で撃つ必殺技も、当て終わってから敵ごとに印の数だけ追撃', () => {
  const state = createBattle([trainer], [foe, foe]);
  for (const u of state.units) u.gauge = u.gaugeMax;
  for (const u of state.units.slice(1)) u.marks = [{ owner: 'A0', turns: 5 }, { owner: 'A0', turns: 5 }];
  const r = resolveTurn(state, { A0: { skill: 3 } }, () => 0.5);
  assert.equal(r.events.filter(e => e.type === 'chase').length, 4);
});

// 死ぬ気でかばうはかばう(2026-12-28。golden-time-cover.test.js)
test('ゴールデンタイムはまての倍率が乗り、ふつうのかばう・反撃は起きない', () => {
  const { a, b, ctx, use, events } = setup([foe, { ...foe }]);
  use(1); endOfTurn(ctx); endOfTurn(ctx);
  const [b0, b1] = ctx.state.units.filter(u => u.side === 'B');
  b1.guarding = true;
  b0.countering = true;
  ctx.events.length = 0;
  use(3);
  assert.equal(events('cover').length, 0);
  assert.equal(events('counter').length, 0);
  assert.equal(events('damage').filter(e => e.target === b0.id).length, 3);
  assert.equal(events('damage')[0].amount, calcDamage(a, b, 60, ctx.rng, { mult: 1.3 }).amount);
});

test('ゴールデンタイムはアレンがいないと使えない', () => {
  const { a } = setup();
  a.gauge = a.gaugeMax;
  assert.equal(canUseSkill(a, 3), true);
  a.dog.alive = false;
  assert.equal(canUseSkill(a, 3), false);
});

test('連携で会心の印が7ターンになる', () => {
  const state = createBattle([foe, trainer], [foe]);
  for (const u of state.units) u.gauge = u.gaugeMax;
  const r = resolveTurn(state, { A0: { skill: 3 }, A1: { skill: 3, anchor: true } }, () => 0);
  assert.equal(r.events.find(e => e.type === 'mark').turns, 7);
});

function rageSetup() {
  const s = setup();
  s.use(0);
  s.use(0);
  s.a.dog.hp = 1;
  applySkill(s.ctx, s.b, { ...attack, target: 'enemyAll' });
  return s;
}

test('逆鱗は強化と独立し、残り香は消えず増えない', () => {
  const { a, b, ctx, events } = rageSetup();
  assert.equal(effectiveStat(a, 'atk'), Math.round(120 * BALANCE.dog.rageStat * 1e6) / 1e6);
  assert.equal(effectiveStat(a, 'def'), Math.round(a.stats.def * BALANCE.dog.rageStat * 1e6) / 1e6);
  assert.deepEqual(skillsOf(a).map(s => s.name), ['怒りの掌底', 'リベンジ', '咆哮', '逆鱗']);
  assert.equal(events('keepsake')[0].count, 2);
  endOfTurn(ctx);
  endOfTurn(ctx);
  applySkill(ctx, a, { ...attack, mark: true }, b.id);
  assert.deepEqual(b.marks.map(m => m.keep), [true, true]);
});

test('逆鱗モードは回復しない(単体・全体)', () => {
  const { a, ctx, events } = rageSetup();
  a.hp = 100;
  applySkill(ctx, a, { kind: 'heal', target: 'self', ratio: 0.5 }, a.id);
  applySkill(ctx, a, { kind: 'heal', target: 'allyAll', ratio: 0.5 });
  assert.equal(a.hp, 100);
  assert.equal(events('heal').length, 0);
  assert.equal(events('healBlocked').length, 2);
});

test('リベンジだけ残り香2つで1.44倍', () => {
  const { a, b, ctx, events, use } = rageSetup();
  for (const i of [1, 0]) {
    use(i);
    assert.equal(events('damage').at(-1).amount, calcDamage(a, b, i ? 200 : 130, ctx.rng, { mult: i ? 1.44 : 1 }).amount);
  }
});

test('行動前に逆鱗になるとまてが仇討ちに変わり敵に当たる', () => {
  const { ctx, a, b } = setup([trainer]);
  a.dog.hp = 1;
  b.gauge = b.gaugeMax;
  const r = resolveTurn(ctx.state, { A0: { skill: 1, anchor: true }, B0: { skill: 3 } }, () => 0.5);
  assert.ok(r.events.some(e => e.name === 'リベンジ'));
  assert.ok(r.events.some(e => e.type === 'damage' && e.target === b.id));
});

test('ミラーで互いのアレンを狙える。不正な指定と非攻撃技は通常対象へ', () => {
  const { a, b, ctx } = setup([trainer, foe]);
  const resolve = (u, id, sk = attack) => resolveTarget(ctx.state, u, sk, id, () => 0);
  assert.equal(resolve(a, 'B0:dog'), 'B0:dog');
  assert.equal(resolve(b, 'A0:dog'), 'A0:dog');
  for (const id of ['B9:dog', 'B1:dog', 'A0:dog']) assert.equal(resolve(a, id), b.id);
  for (const kind of ['parcel', 'refuse', 'debuff', 'poison']) {
    assert.equal(resolve(a, 'B0:dog', { kind, target: 'enemy' }), b.id);
  }
});

test('アレンは反撃・毒を無視し、自分への追加効果は残る', () => {
  const { a, b, ctx, events } = setup([trainer, foe]);
  b.countering = true;
  applySkill(ctx, a, { ...attack, kind: 'poison', sure: true, also: [
    { kind: 'buff', target: 'self', stat: 'atk', mult: 1.2, turns: 2 },
    { kind: 'healBlock', target: 'enemy', turns: 2 },
  ] }, 'B0:dog');
  assert.equal(events('dogDamage').length, 1);
  assert.equal(events('damage').length + events('status').length + events('counter').length, 0);
  assert.equal(a.mods.length, 1);
});

test('先に倒れたアレンから生存ユニットへ選び直す', () => {
  const state = createBattle([foe, foe], [trainer]);
  state.units[2].dog.hp = 1;
  const cmd = { skill: 0, target: 'B0:dog' };
  const r = resolveTurn(state, { A0: cmd, A1: cmd }, () => 0.5);
  assert.equal(r.events.find(e => e.type === 'retarget').from, cmd.target);
  assert.equal(r.events.filter(e => e.type === 'dogDamage').length, 1);
});

test('遠吠えでMP不足になったら技1で敵を攻撃', () => {
  const { ctx } = setup([trainer]);
  const r = resolveTurn(ctx.state, { A0: { skill: 1, anchor: true }, B0: { skill: 2 } }, () => 0.5);
  assert.ok(r.events.some(e => e.actor === 'A0' && e.name === 'マーキング'));
  assert.ok(r.events.some(e => e.type === 'mark' && e.unit === 'B0'));
});

test('全体必殺でアレンにも3回命中し、非会心なら印なし', () => {
  const { use, events } = setup([trainer]);
  use(3);
  assert.equal(events('dogDamage').length, 3);
  assert.equal(events('mark').length, 0);
});

test('逆鱗: 受けるダメージ(継続ダメージも)は0.4倍', () => {
  const { a, b, ctx } = rageSetup();
  assert.equal(damageTaken(a), 0.4);
  const r = makeRngFixed();
  const plain = calcDamage(b, { ...a, rage: false, stats: { ...a.stats, def: a.stats.def * BALANCE.dog.rageStat } }, 100, r).amount;
  assert.ok(Math.abs(calcDamage(b, a, 100, makeRngFixed()).amount - plain * 0.4) <= 1);
  a.hp = 100;
  a.dots.push({ kind: 'burn', dmg: 100, turns: 1, from: b.id });
  endOfTurn(ctx);
  assert.equal(a.hp, 60);
});

test('逆鱗に入るとHP・MP(最大と今)も逆鱗の倍率(rageStat)', () => {
  const s = setup();
  const { a } = s;
  const hp = a.hp, mp = a.mp, max = a.stats.hp, maxMp = a.stats.mp;
  s.use(0); s.use(0);
  const hp2 = a.hp, mp2 = a.mp;
  a.dog.hp = 1;
  applySkill(s.ctx, s.b, { ...attack, target: 'enemyAll' });
  assert.equal(a.rage, true);
  const k = BALANCE.dog.rageStat;
  assert.equal(a.stats.hp, Math.round(max * k));
  assert.equal(a.stats.mp, Math.round(maxMp * k));
  assert.ok(a.mp === Math.round(mp2 * k));
});

test('死ぬ気でかばうはアレンへの単体攻撃と全体攻撃、ふつうのかばうは単体攻撃をかばう', () => {
  const state = createBattle([trainer, mate], [foe]);
  const [a, g, b] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  const wide = { kind: 'guard', target: 'self', takeMult: 1.2, wide: true };
  applySkill(ctx, g, wide);
  const hp = g.hp;
  applySkill(ctx, b, attack, `${a.id}:dog`);
  assert.equal(a.dog.hp, a.dog.max);
  assert.ok(g.hp < hp);
  assert.ok(ctx.events.some(e => e.type === 'cover' && e.guard === g.id && e.for === `${a.id}:dog`));
  const hp2 = g.hp;
  applySkill(ctx, b, { ...attack, target: 'enemyAll' });
  assert.equal(a.dog.hp, a.dog.max);
  assert.ok(hp2 - g.hp > 0);
  // ふつうのかばう
  endOfTurn(ctx);
  applySkill(ctx, g, { kind: 'guard', target: 'self' });
  const hp3 = g.hp;
  applySkill(ctx, b, attack, `${a.id}:dog`);
  assert.equal(a.dog.hp, a.dog.max);
  assert.ok(g.hp < hp3);
  applySkill(ctx, b, { ...attack, target: 'enemyAll' });
  assert.ok(a.dog.hp < a.dog.max);
});

test('かばわれた攻撃でも、受けたキャラにマーキングがあれば追撃する', () => {
  const state = createBattle([trainer], [foe, mate]);
  const [a, b, g] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  applySkill(ctx, g, { kind: 'guard', target: 'self' });
  applySkill(ctx, a, attack, b.id);
  assert.equal(ctx.events.filter(e => e.type === 'chase').length, 0);
  g.marks = [{ owner: a.id, turns: 3 }];
  applySkill(ctx, a, attack, b.id);
  assert.ok(ctx.events.some(e => e.type === 'cover' && e.guard === g.id));
  assert.deepEqual(ctx.events.filter(e => e.type === 'chase').map(e => e.target), [g.id]);
});

// 2026-12-28 ユーザー指示: アレンの追撃は単体の攻撃なので、かばう・死ぬ気でかばうでかばえる
test('追撃: かばうの構えの味方が代わりに受ける(被ダメ倍率が乗る。かばうキャラにマーキングは要らない)', async () => {
  const { chase } = await import('../src/battle/dog.js');
  const base = () => {
    const state = createBattle([trainer, mate], [foe, foe]);
    const [a, ally, b0, b1] = state.units;
    return { state, a, ally, b0, b1, ctx: { state, events: [], rng: () => 0.5 } };
  };
  // くらべる: 構えなしで B1 に追撃
  const plain = base();
  plain.b1.marks = [{ owner: plain.a.id, turns: 5 }];
  chase(plain.ctx, plain.a, plain.b1);
  const want = plain.ctx.events.find(e => e.type === 'damage').amount;
  for (const wide of [false, true]) {
    const { a, ally, b0, b1, ctx } = base();
    b0.marks = [{ owner: a.id, turns: 5 }];
    Object.assign(b1, { guarding: true, guardMult: 1.3, guardWide: wide });
    applySkill(ctx, ally, { ...attack, target: 'enemyAll' });
    const seq = ctx.events.filter(e => ['damage', 'chase', 'cover'].includes(e.type)).map(e => e.type + ':' + (e.target ?? e.guard + '>' + e.for));
    // 全体攻撃は死ぬ気でかばうだけがかばう。追撃はどちらでもかばう
    assert.deepEqual(seq, wide
      ? ['cover:B1>B0', 'damage:B1', 'damage:B1']
      : ['damage:B0', 'damage:B1', 'chase:B0', 'cover:B1>B0', 'damage:B1'], String(wide));
    if (!wide) {
      const got = ctx.events.filter(e => e.type === 'damage').at(-1).amount;
      assert.ok(Math.abs(got - want * 1.3) <= 1, `${got} vs ${want}`);
      assert.equal(ctx.events.some(e => e.type === 'counter'), false);
    }
  }
});

test('追撃: 死ぬ気でかばうでも代わりに受け、知らせは追撃の知らせのあと、ダメージの前に出る', async () => {
  const { chaseAll } = await import('../src/battle/dog.js');
  const state = createBattle([trainer, mate], [foe, foe, foe]);
  const [a, , b0, b1, b2] = state.units;
  const ctx = { state, events: [], rng: () => 0.5 };
  b0.marks = [{ owner: a.id, turns: 5 }];
  b1.marks = [{ owner: a.id, turns: 5 }];
  Object.assign(b2, { guarding: true, guardMult: 1.2, guardWide: true });
  chaseAll(ctx, a, [b0, b1]);
  assert.deepEqual(ctx.events.filter(e => ['damage', 'chase', 'cover'].includes(e.type)).map(e => e.type + ':' + (e.target ?? e.guard + '>' + e.for)),
    ['chase:B0', 'chase:B1', 'cover:B2>B0', 'cover:B2>B1', 'damage:B2', 'damage:B2']);
});
