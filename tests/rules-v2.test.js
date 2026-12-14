import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { getUnit } from '../src/battle/state.js';
import { normalizeCommands } from '../src/battle/commands.js';
import { BALANCE } from '../src/data/balance.js';
import { CHARACTERS } from '../src/data/characters.js';
import { battle, spd } from './helpers.js';

// バランス調整②(docs/superpowers/specs/2026-12-13-balance-rules-v2-design.md)
const mid = () => 0.5;   // 会心なし・乱数幅固定・確率 0.5
const tank = [{ stats: { hp: 99999, spd: 30 } }, { stats: { hp: 99999, spd: 20 } }, { stats: { hp: 99999, spd: 10 } }];
const bGuard = { B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } };
const aGuard = { A0: { skill: 1 }, A1: { skill: 1 }, A2: { skill: 1 } };
const actors = events => events.filter(e => e.type === 'action').map(e => e.actor);
const dmg = (events, actor) => events.filter(e => e.type === 'damage' && e.actor === actor).map(e => e.amount);
const full = (s, ...ids) => ids.forEach(id => { const u = getUnit(s, id); u.gauge = u.gaugeMax; });
const dotSkill = (dot, chance = 1) => ({ name: 'd', kind: 'poison', dot, target: 'enemy', chance, mp: 0 });
// A0 の技2を差し替えた状態で戦わせる(CHARACTERS は共有なので戻す)
function withSkill(charId, index, skill, fn) {
  const c = CHARACTERS[charId]; const old = c.skills[index];
  c.skills[index] = skill;
  try { return fn(); } finally { c.skills[index] = old; }
}

// ---- 先制の廃止 ----
test('先制はなくなり、データにも残っていない', () => {
  for (const c of Object.values(CHARACTERS)) assert.notEqual(c.trait, 'firstStrike', c.id);
});

// ---- 継続ダメージ ----
test('毒: かけた人の攻撃×0.5 を3ターン、重ねると足される', () => {
  withSkill('p2-sr', 2, dotSkill('poison'), () => {
    const s = battle([{ stats: { atk: 100, spd: 100 } }, {}, {}], tank);
    getUnit(s, 'B0').trait = null;   // 仮キャラ p2-sr は毒無効
    let r = resolveTurn(s, { A0: { skill: 2, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    let ticks = r.events.filter(e => e.type === 'dot' && e.unit === 'B0');
    assert.deepEqual(ticks.map(e => [e.kind, e.amount]), [['poison', 50]]);
    r = resolveTurn(r.state, { A0: { skill: 2, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    ticks = r.events.filter(e => e.type === 'dot' && e.unit === 'B0');
    assert.equal(ticks.reduce((a, e) => a + e.amount, 0), 100);   // 2つ重なって 50 + 50
    assert.deepEqual(getUnit(r.state, 'B0').dots.map(d => d.turns), [1, 2]);
  });
});

test('食撃: 与えたダメージぶん、かけた人が回復する', () => {
  withSkill('p2-sr', 2, dotSkill('devour'), () => {
    const s = battle([{ stats: { atk: 100, spd: 100 } }, {}, {}], tank);
    getUnit(s, 'A0').hp = 100;
    const r = resolveTurn(s, { A0: { skill: 2, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    const t = r.events.find(e => e.type === 'dot' && e.unit === 'B0');
    assert.equal(t.kind, 'devour');
    assert.equal(t.amount, Math.round(100 * BALANCE.dots.devour.ratio));
    assert.ok(r.events.some(e => e.type === 'heal' && e.unit === 'A0' && e.amount === t.amount));
  });
});

test('毒無効は毒だけ防ぎ、やけどは防がない。治療(cure)はすべての継続ダメージを消す', () => {
  const s = battle([{ stats: { spd: 100 } }, {}, {}], tank);
  getUnit(s, 'B0').trait = 'poisonImmune';
  withSkill('p2-sr', 2, dotSkill('poison'), () => {
    const r = resolveTurn(s, { A0: { skill: 2, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    assert.equal(getUnit(r.state, 'B0').dots.length, 0);
  });
  withSkill('p2-sr', 2, dotSkill('burn'), () => {
    const r = resolveTurn(s, { A0: { skill: 2, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    assert.equal(getUnit(r.state, 'B0').dots[0].kind, 'burn');
  });
});

test('タフネス: 受ける継続ダメージが半分', () => {
  withSkill('p2-sr', 2, dotSkill('poison'), () => {
    const s = battle([{ stats: { atk: 100, spd: 100 } }, {}, {}], tank);
    getUnit(s, 'B0').trait = 'tough';
    const r = resolveTurn(s, { A0: { skill: 2, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    assert.equal(r.events.find(e => e.type === 'dot' && e.unit === 'B0').amount, 25);
  });
});

test('浄化: 生きていれば、味方の継続ダメージが1ターン早く切れる', () => {
  const s = battle(tank, [{ stats: { hp: 99999 } }, { stats: { hp: 99999 } }, { stats: { hp: 99999 } }]);
  getUnit(s, 'B2').trait = 'cleanse';
  getUnit(s, 'B0').dots = [{ kind: 'poison', dmg: 10, turns: 3, from: 'A0' }];
  const r = resolveTurn(s, { ...aGuard, ...bGuard }, mid);
  assert.deepEqual(getUnit(r.state, 'B0').dots.map(d => d.turns), [1]);
});

test('浄化: 残り1・2ターンの継続ダメージや重ねがけでも、消える前に必ず1回はダメージが入る(浄化の味方が2人でも)', () => {
  const s = battle(tank, [{ stats: { hp: 99999 } }, { stats: { hp: 99999 } }, { stats: { hp: 99999 } }]);
  getUnit(s, 'B1').trait = 'cleanse'; getUnit(s, 'B2').trait = 'cleanse';
  getUnit(s, 'B0').dots = [
    { kind: 'poison', dmg: 10, turns: 1, from: 'A0' },
    { kind: 'poison', dmg: 10, turns: 2, from: 'A0' },   // 重ねがけ
    { kind: 'burn', dmg: 7, turns: 2, from: 'A1' },
  ];
  const r = resolveTurn(s, { ...aGuard, ...bGuard }, mid);
  assert.deepEqual(r.events.filter(e => e.type === 'dot' && e.unit === 'B0').map(e => e.amount), [10, 10, 7]);
  assert.deepEqual(getUnit(r.state, 'B0').dots, []);
});

test('浄化: このターンにかけられた継続ダメージも、ターンの終わりに1回は入る', () => {
  withSkill('p2-sr', 2, dotSkill('burn'), () => {   // B0 の仮キャラは毒無効なのでやけどで
    const s = battle([{ stats: { atk: 100, spd: 100 } }, {}, {}], tank);   // 相手のかばうより先に動く
    getUnit(s, 'B2').trait = 'cleanse';
    const r = resolveTurn(s, { A0: { skill: 2, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    assert.ok(r.events.some(e => e.type === 'status' && e.unit === 'B0'));
    assert.equal(r.events.filter(e => e.type === 'dot' && e.unit === 'B0').length, 1);
  });
});

// ---- MP の回復 ----
test('ターンの終わりに MP +10(最大まで)、MP回復+ は +15', () => {
  const s = battle(tank, tank);
  getUnit(s, 'A0').mp = 0;
  getUnit(s, 'A1').mp = 0; getUnit(s, 'A1').trait2 = 'mpRegen';
  getUnit(s, 'A2').mp = getUnit(s, 'A2').stats.mp - 2;
  const r = resolveTurn(s, { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, ...bGuard }, mid);
  assert.equal(getUnit(r.state, 'A0').mp, 10);
  assert.equal(getUnit(r.state, 'A1').mp, 15);
  assert.equal(getUnit(r.state, 'A2').mp, getUnit(r.state, 'A2').stats.mp);
});

// ---- 連携 ----
test('連携: 2人なら2人とも ×1.2、3人なら3人とも ×1.3', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  const alone = id => dmg(resolveTurn((full(s, id), s), { ...aGuard, ...bGuard, [id]: { skill: 3, target: 'B1' } }, mid).events, id)[0];
  const base = { A0: alone('A0'), A1: alone('A1'), A2: alone('A2') };
  const two = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' }, A2: { skill: 1 } }, mid).events;
  for (const id of ['A0', 'A1']) assert.ok(Math.abs(dmg(two, id)[0] / base[id] - 1.2) < 0.02, id);
  const three = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' }, A2: { skill: 3, target: 'B1' } }, mid).events;
  for (const id of ['A0', 'A1', 'A2']) assert.ok(Math.abs(dmg(three, id)[0] / base[id] - 1.3) < 0.02, id);
  assert.deepEqual(three.filter(e => e.type === 'combo').map(e => [e.count, e.mult]), [[3, 1.3], [3, 1.3], [3, 1.3]]);
});

// ---- アンカー ----
test('アンカー: 「最後に動く」を選ぶと全員の後に動き、ダメージ ×1.5。選ばなければ普段どおり', () => {
  const s = battle([{ stats: { spd: 100, atk: 1000 } }, spd(90), spd(80)], tank);
  getUnit(s, 'A0').trait2 = 'anchor';
  const normal = resolveTurn(s, { A0: { skill: 0, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid).events;
  assert.equal(actors(normal)[0], 'A0');
  const last = resolveTurn(s, { A0: { skill: 0, target: 'B0', anchor: true }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid).events;
  assert.equal(actors(last).at(-1), 'A0');
  assert.ok(Math.abs(dmg(last, 'A0')[0] / dmg(normal, 'A0')[0] - 1.5) < 0.02);
  assert.ok(last.some(e => e.type === 'trait' && e.unit === 'A0' && e.trait === 'anchor'));
});

test('アンカーを持たないキャラの anchor は無視される', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  const ev = resolveTurn(s, { A0: { skill: 0, target: 'B0', anchor: true }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid).events;
  assert.equal(actors(ev)[0], 'A0');
});

// ---- 聖なる光 ----
test('聖なる光: 攻撃の技のあと確率で同じ技をもう1回(MP なし・行動ゲージなし)。必殺技では起きない', () => {
  const old = BALANCE.holyChance;
  BALANCE.holyChance = 1;
  try {
    const s = battle([spd(100), spd(90), spd(80)], tank);
    getUnit(s, 'A0').trait2 = 'holyLight';
    const r = resolveTurn(s, { A0: { skill: 0, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    assert.equal(dmg(r.events, 'A0').length, 2);
    assert.ok(r.events.some(e => e.type === 'trait' && e.unit === 'A0' && e.trait === 'holyLight'));
    assert.equal(getUnit(r.state, 'A0').gauge, BALANCE.gauge.action);
    const guard = resolveTurn(s, { A0: { skill: 1 }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    assert.ok(!guard.events.some(e => e.type === 'trait' && e.trait === 'holyLight'));   // 攻撃でない技では起きない
    full(s, 'A0');
    const sp = resolveTurn(s, { A0: { skill: 3, target: 'B0' }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard }, mid);
    assert.equal(dmg(sp.events, 'A0').length, 1);
  } finally { BALANCE.holyChance = old; }
  assert.equal(BALANCE.holyChance, 0.2);
});

// ---- スモール ----
test('スモール: ターンの始めに HP 80%以上なら、2つ目の技も続けて使う。80%未満なら1回', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  const a0 = getUnit(s, 'A0'); a0.trait2 = 'small';
  const cmd = { A0: { skill: 0, target: 'B0', second: { skill: 2, target: 'A1' } }, A1: { skill: 1 }, A2: { skill: 1 }, ...bGuard };
  let r = resolveTurn(s, cmd, mid);
  assert.deepEqual(actors(r.events).slice(0, 2), ['A0', 'A0']);
  assert.equal(r.events.filter(e => e.type === 'action' && e.actor === 'A0')[1].skillIndex, 2);
  a0.hp = Math.floor(a0.stats.hp * 0.79);
  r = resolveTurn(s, cmd, mid);
  assert.equal(actors(r.events).filter(id => id === 'A0').length, 1);
});

test('スモール: 2回目に必殺技・MP不足の技は技1になり、2回目を選んでいなければ技1(未選択は技1)', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  const a0 = getUnit(s, 'A0'); a0.trait2 = 'small'; full(s, 'A0');
  let n = normalizeCommands(s, { A0: { skill: 3, target: 'B0', second: { skill: 3, target: 'B0' } } }, mid);
  assert.deepEqual(n.A0.second.skill, 0);
  a0.mp = 5;   // 技2(MP 5)の後に技3(MP 10)は足りない
  n = normalizeCommands(s, { A0: { skill: 1, second: { skill: 2, target: 'A1' } } }, mid);
  assert.equal(n.A0.second.skill, 0);
  n = normalizeCommands(s, { A0: { skill: 1 } }, mid);
  assert.equal(n.A0.second.skill, 0);
  n = normalizeCommands(s, {}, mid);
  assert.equal(n.A0.second.skill, 0);
});

test('スモールでないキャラの second は捨てる', () => {
  const s = battle();
  const n = normalizeCommands(s, { A0: { skill: 0, target: 'B0', second: { skill: 0, target: 'B1' } } }, mid);
  assert.equal(n.A0.second, undefined);
});

test('MP回復+: ターンの終わりに特性の知らせを出してから MP を回復する', () => {
  const s = battle();
  const u = getUnit(s, 'A0'); u.trait2 = 'mpRegen'; u.mp = 0;
  const ev = resolveTurn(s, {}, mid).events;
  const i = ev.findIndex(e => e.type === 'trait' && e.trait === 'mpRegen' && e.unit === 'A0');
  assert.ok(i >= 0);
  assert.deepEqual(ev[i + 1], { type: 'mp', unit: 'A0', mp: 15 });
});
