// 仕様の組み合わせ(2026-12-26 見直し): アンカー・かばう・連携・蘇生などが重なったときの動き
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { createBattle } from '../src/battle/state.js';
import { resolveTurn } from '../src/battle/turn.js';
import { chaseAll, hitDog } from '../src/battle/dog.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';

const f = id => ({ charId: id, stats: CHARACTERS[id].base });
const rng = () => 0.5;

test('アンカーで最後に撃ったゴールデンタイムは、アレンの攻撃も1.5倍', () => {
  const run = anchor => {
    const s = createBattle([f('matsumura-ssr-dog'), f('ogata-ssr'), f('sugai-ssr')], [f('sugai-ssr'), f('nakata-ssr'), f('kazuma-ssr')]);
    s.units[0].gauge = 120;
    const r = resolveTurn(s, { A0: { skill: 3, anchor } }, rng);
    return r.events.filter(e => e.type === 'damage' && e.actor === 'A0').map(e => e.amount);
  };
  const plain = run(false), anchored = run(true);
  assert.equal(plain.length, anchored.length);
  plain.forEach((d, i) => assert.ok(Math.abs(anchored[i] - d * 1.5) <= 1, `${anchored[i]} ≒ ${d}×1.5`));
});

test('蘇生すると、索敵・マーキング・BAN・回復無効も消える', () => {
  const s = createBattle([f('naoto-ssr-bd'), f('ogata-ssr'), f('sugai-ssr')], [f('kinpara-ssr-bd'), f('matsumura-ssr-dog'), f('kazuma-ssr')]);
  const t = s.units[2];
  Object.assign(t, { alive: false, hp: 0, spots: [{ turns: 4 }], marks: [{ owner: 'B1', turns: 2 }], ban: { skill: 'キック', turns: 2 }, healBlock: 2 });
  applySkill({ state: s, events: [], rng }, s.units[0], CHARACTERS['naoto-ssr-bd'].skills[3], 'A2');
  assert.equal(t.alive, true);
  assert.deepEqual([t.spots, t.marks, t.ban, t.healBlock], [undefined, undefined, undefined, 0]);
});

test('BAN の相手が倒れて別の敵に移ったら、封じる技はその敵の既定', () => {
  const s = createBattle([f('kinpara-ssr-bd'), f('ogata-ssr'), f('sugai-ssr')], [f('sugai-ssr'), f('nakata-ssr'), f('kazuma-ssr')]);
  const [u, , , dead] = s.units;
  u.mp = u.stats.mp;
  Object.assign(dead, { alive: false, hp: 0 });
  // 倒れた B0 に技3を封じるつもり → 移った先では既定(MP の一番重い技)
  const r = resolveTurn(s, { A0: { skill: 1, target: 'B0', ban: 2 } }, rng);
  const ban = r.events.find(e => e.type === 'ban');
  const to = CHARACTERS[r.state.units.find(x => x.id === ban.unit).charId];
  const heaviest = to.skills.slice(0, 3).reduce((a, b) => (b.mp > a.mp ? b : a));
  assert.equal(ban.skill, heaviest.name);
});

test('MP 不足で通常攻撃に替わっている技も、もとの技の名前で封じる', () => {
  const s = createBattle([f('kinpara-ssr-bd'), f('ogata-ssr'), f('sugai-ssr')], [f('kinpara-ssr-bd'), f('nakata-ssr'), f('kazuma-ssr')]);
  const [u, , , t] = s.units;
  u.mp = u.stats.mp;
  t.mp = 0;
  const r = resolveTurn(s, { A0: { skill: 1, target: 'B0', ban: 0 } }, rng);
  assert.equal(r.events.find(e => e.type === 'ban').skill, '閃光弾');
});

const dog = 'matsumura-ssr-dog';
const post = 'ogata-ssr-post';
const kinpara = 'kinpara-ssr-bd';
const guard = 'ogata-ssr';
const nakata = 'nakata-ssr';
const skill = (unit, index) => CHARACTERS[unit.charId].skills[index];

function battle(a, b) {
  return { state: createBattle(a.map(f), b.map(f)), events: [], rng };
}

function redeliveryBattle() {
  const ctx = battle([dog], [post, guard]);
  const [owner, sender] = ctx.state.units;
  owner.hp = sender.hp = 1;
  applySkill(ctx, sender, skill(sender, 1), owner.id, { delay: 3 });
  return ctx;
}

test('ゴールデンタイムの途中で忠犬によりアレンが倒れたら残りのヒットは撃たない', () => {
  const ctx = redeliveryBattle();
  const [owner, sender, other] = ctx.state.units;
  applySkill(ctx, owner, skill(owner, 3));
  assert.equal(sender.alive, false);
  assert.equal(owner.dog.alive, false);
  assert.equal(other.hp, other.stats.hp);
});

test('追撃の途中で忠犬によりアレンが倒れたら同じ回の残りの追撃も撃たない', () => {
  const ctx = redeliveryBattle();
  const [owner, sender, other] = ctx.state.units;
  for (const t of [sender, other]) t.marks = [{ owner: owner.id, turns: 2 }];
  chaseAll(ctx, owner, [sender, other]);
  assert.equal(sender.alive, false);
  assert.equal(owner.dog.alive, false);
  assert.equal(other.hp, other.stats.hp);
});

test('継続ダメージで郵便屋さんが倒れたとき残り1ターンの防御強化を持つ宛先への再配達ダメージは陣営によらない', () => {
  const run = side => {
    const ctx = side === 'A' ? battle([post], [guard]) : battle([guard], [post]);
    const sender = ctx.state.units.find(u => u.side === side);
    const target = ctx.state.units.find(u => u.side !== side);
    target.mods.push({ stat: 'def', mult: 1.5, turns: 1 });
    sender.hp = 1;
    sender.dots.push({ kind: 'burn', dmg: 10, turns: 1 });
    applySkill(ctx, sender, skill(sender, 1), target.id, { delay: 3 });
    endOfTurn(ctx);
    assert.equal(sender.alive, false);
    assert.ok(target.hp < target.stats.hp);
    return target.stats.hp - target.hp;
  };
  assert.equal(run('A'), run('B'));
});

test('スモールの技1がBANされても2回目に選んだ通常攻撃は発動する', () => {
  const { state } = battle([nakata], [guard]);
  const [u] = state.units;
  u.ban = { skill: skill(u, 0).name, turns: 2 };
  const { events } = resolveTurn(state, { A0: { skill: 1, second: { skill: 0, target: 'B0' } } }, rng);
  assert.deepEqual(events.filter(e => e.type === 'action' && e.actor === u.id).map(e => e.name), ['かばう', '通常攻撃']);
});

test('MP不足で通常攻撃を選んだきんぱらは行動前に味方がMPを15以上に戻しても通常攻撃を使う', () => {
  const { state } = battle([kinpara, 'naoto-ssr-bd'], [guard]);
  const [u, healer] = state.units;
  u.mp = 10;
  healer.mp = healer.stats.mp;
  healer.stats.spd = 200;
  const { events } = resolveTurn(state, { A0: { skill: 0, target: 'B0' }, A1: { skill: 1 } }, rng);
  const action = events.find(e => e.type === 'action' && e.actor === u.id);
  assert.equal(action.name, '通常攻撃');
  assert.equal(action.mp, 20);
});

test('まつむらがまてを使った後にきんぱらが技2をBANするとまてが封じられる', () => {
  const { state } = battle([dog], [kinpara]);
  state.units[0].stats.spd = 200;
  state.units[1].mp = state.units[1].stats.mp;
  const { events } = resolveTurn(state, { A0: { skill: 1 }, B0: { skill: 1, target: 'A0', ban: 1 } }, rng);
  assert.equal(events.find(e => e.type === 'action').name, 'まて');
  assert.equal(events.find(e => e.type === 'ban').skill, 'まて');
});

test('連携の最速の仲間が行動前に倒れたら生きている仲間のうち最速の番に残りの必殺技を撃つ', () => {
  const { state } = battle(['yamaguchi-ssr', guard, 'sugai-ssr'], ['sugai-ssr', guard]);
  const [first, next, last, killer, between] = state.units;
  [killer, first, between, next, last].forEach((u, i) => { u.stats.spd = 150 - i * 20; });
  first.hp = 1;
  for (const u of [first, next, last]) u.gauge = u.gaugeMax;
  const { events } = resolveTurn(state, {
    A0: { skill: 3 }, A1: { skill: 3 }, A2: { skill: 3 },
    B0: { skill: 0, target: 'A0' }, B1: { skill: 0, target: 'A1' },
  }, rng);
  assert.deepEqual(events.filter(e => e.type === 'action').map(e => [e.actor, e.skillIndex]),
    [['B0', 0], ['B1', 0], ['A1', 3], ['A2', 3]]);
});

test('敵のアレンへのゴールデンタイムにはまての倍率が乗り死ぬ気でかばうも効かない', () => {
  const run = (stay, cover) => {
    const ctx = battle([dog], [dog, guard]);
    const [owner, enemy, g] = ctx.state.units;
    owner.stay = stay;
    if (cover) applySkill(ctx, g, skill(g, 1));
    applySkill(ctx, owner, skill(owner, 3));
    return ctx.events.filter(e => e.type === 'dogDamage' && e.owner === enemy.id).map(e => e.amount);
  };
  const base = run(0, false), boosted = run(1, false);
  assert.ok(base.length && boosted.length);
  assert.ok(Math.abs(boosted[0] - base[0] * 1.3) <= 1);
  assert.deepEqual(run(1, true), boosted);
});

test('まつむらの防御弱体と索敵はアレンへのダメージに影響しない', () => {
  const run = (mods, spots) => {
    const ctx = battle([guard], [dog]);
    const [actor, owner] = ctx.state.units;
    Object.assign(owner, { mods, spots });
    hitDog(ctx, actor, owner, 100);
    return ctx.events.find(e => e.type === 'dogDamage').amount;
  };
  const base = run([], []);
  assert.equal(run([{ stat: 'def', mult: 0.5, turns: 2 }], []), base);
  assert.equal(run([], [{ turns: 2 }]), base);
});

test('死ぬ気でかばうで全体攻撃を受けると論破の回復無効はかばったキャラだけにかかる', () => {
  const ctx = battle(['yamaguchi-ssr'], [guard, nakata]);
  const [actor, g, ally] = ctx.state.units;
  applySkill(ctx, g, skill(g, 1));
  applySkill(ctx, actor, skill(actor, 3));
  assert.deepEqual([g.healBlock, ally.healBlock], [2, 0]);
});

test('なかたが受取拒否をかばうと返されるダメージが1.3倍になる', () => {
  const ctx = battle([post], [nakata, guard]);
  const [sender, g, ally] = ctx.state.units;
  sender.takenThisTurn = 200;
  applySkill(ctx, g, skill(g, 1));
  applySkill(ctx, sender, skill(sender, 2), ally.id);
  assert.equal(g.stats.hp - g.hp, 130);
  assert.equal(ally.hp, ally.stats.hp);
});

test('返すダメージが0の受取拒否には反撃の構えの相手も反撃しない', () => {
  const ctx = battle([post], [guard]);
  const [sender, target] = ctx.state.units;
  sender.healBlock = 2; // ダメージは返さず、回復無効だけを移す
  target.countering = true;
  applySkill(ctx, sender, skill(sender, 2), target.id);
  assert.equal(target.healBlock, 2);
  assert.equal(ctx.events.some(e => e.type === 'counter'), false);
  assert.equal(sender.hp, sender.stats.hp);
});

test('ターン終了でカフェイン中毒の回復無効が切れると中毒も終わる', () => {
  const ctx = battle([nakata], [guard]);
  const [u] = ctx.state.units;
  Object.assign(u, { addicted: true, healBlock: 1 });
  endOfTurn(ctx);
  assert.equal(u.healBlock, 0);
  assert.equal(u.addicted, false);
});

test('死ぬ気でかばうのキャラが全体攻撃の途中で倒れても、追加効果は守られた味方に流れない', () => {
  const ctx = battle(['yamaguchi-ssr'], [nakata, guard]);
  const [actor, ally, g] = ctx.state.units;
  applySkill(ctx, g, skill(g, 1));
  Object.assign(g, { hp: 1, traitUsed: true });   // 一度だけ復活を使い切っておく
  applySkill(ctx, actor, skill(actor, 3));
  assert.equal(g.alive, false);
  assert.equal(ally.hp, ally.stats.hp);
  assert.equal(ally.healBlock, 0);
});

test('持ち主に付いた索敵は、アレンの攻撃の会心率を下げない', async () => {
  const { dogStrike } = await import('../src/battle/dog.js');
  const { BALANCE } = await import('../src/data/balance.js');
  const team = ['matsumura-ssr-dog', 'ogata-ssr', 'sugai-ssr'].map(charId => ({ charId, stats: CHARACTERS[charId].base }));
  const state = createBattle(team, team);
  const [owner, , , t] = state.units;
  owner.spots = [{ turns: 3 }, { turns: 3 }, { turns: 3 }];
  const rate = Math.min(BALANCE.critMax, owner.stats.foc * BALANCE.critPerFocus) + (owner.deep?.crit || 0);
  const ctx = { state, events: [], rng: () => rate * 0.99 };   // 索敵なしの会心率ぎりぎり下(索敵が効くと外れる)
  assert.equal(dogStrike(ctx, owner, t, 100).crit, true);
});
