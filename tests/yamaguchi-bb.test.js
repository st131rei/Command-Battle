import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { createBattle, canUseSkill } from '../src/battle/state.js';
import { applySkill, endOfTurn } from '../src/battle/effects.js';
import { resolveTurn } from '../src/battle/turn.js';
import { strike } from '../src/battle/damage.js';
import { normalizeCommands } from '../src/battle/commands.js';
import { cpuCommands } from '../src/battle/ai.js';
import { createPicker, skillOptions } from '../src/ui/picker.js';
import { banners } from '../src/game/gacha.js';
import { hardRule } from '../src/game/hard.js';
import { dogId } from '../src/battle/dog.js';
import { formatEvent } from '../src/ui/log.js';

const id = 'yamaguchi-ssr-bb';
const { skills } = CHARACTERS[id];
const rng = () => 0.99;
const attack = { kind: 'attack', target: 'enemy', power: 60 };
function setup(ally = 'ogata-ssr-post', enemy = 'ogata-ssr-post') {
  const f = (charId, spd) => ({ charId, stats: { ...CHARACTERS[charId].base, hp: 1000, spd } });
  const state = createBattle([f(id, 10), f(ally, 50)], [f(enemy, 150)]);
  const [a, b, x] = state.units;
  return { state, a, b, x, rng, events: [] };
}
const hits = (ctx, actor) => ctx.events.filter(e => e.type === 'damage' && e.actor === actor.id);

test('盗塁は通常・かばう・アレンのどの場合も回復せず味方の攻撃を上げる', () => {
  for (const mode of ['direct', 'guard', 'dog']) {
    const c = setup(undefined, mode === 'dog' ? 'matsumura-ssr-dog' : undefined), { a, b, x } = c;
    const before = x.hp;
    a.hp = 100;
    if (mode === 'guard') {
      b.side = x.side;
      b.guarding = true;
      b.hp = 7;
    } else if (mode === 'dog') {
      x.dog.hp = 7;
    } else {
      x.hp = 7;
    }
    applySkill(c, a, skills[0], mode === 'dog' ? dogId(x) : x.id);
    assert.equal(a.hp, 100, mode);
    const m = (mode === 'guard' ? a : b).mods[0];
    assert.deepEqual([m.stat, m.mult], ['atk', 1.3], mode);
    if (mode === 'guard') assert.equal(x.hp, before);
    if (mode === 'dog') assert.equal(x.dog.hp, 0);
  }
});

test('回復なしでは盗塁を持つやまぐちを選べる', () => {
  assert.equal(hardRule('no-heal').check({}, [id]), '');
});

test('蘇生はファインプレーの効果だけを消し、使用回数を残す', () => {
  const c = setup(), { a, b } = c;
  applySkill(c, a, skills[2], a.id);
  a.hp = 0;
  a.alive = false;
  applySkill(c, b, { kind: 'revive', target: 'allyDown', ratio: 0.5 }, a.id);
  assert.ok(a.alive);
  assert.equal(a.finePlay, undefined);
  assert.equal(a.finePlayUses, 1);
});

test('CPUは逆鱗中の味方も自分もファインプレーで守る', () => {
  const { state, a, b } = setup('matsumura-ssr-dog');
  a.mp = 20;
  b.dog.alive = false;
  b.rage = true;
  for (const t of [b, a]) {
    t.hp = 100;
    assert.deepEqual(cpuCommands(state, 'A', rng, { smart: 1 })[a.id], { skill: 2, target: t.id });
    t.hp = 1000;
  }
});

test('ファインプレーの戦闘ログに対象の名前が出る', () => {
  const c = setup(), { a, b, state } = c;
  for (const t of [a, b]) {
    applySkill(c, a, skills[2], t.id);
    const line = formatEvent(c.events.at(-1), state, 'A');
    assert.ok(line.text.includes(t.name));
    assert.match(line.text, /ファインプレー/);
  }
});

test('スピードスターの説明に先制技を選んだ場合の例外がある', () => {
  const spec = CHARACTERS[id].spec.find(s => s.h === 'スピードスター');
  assert.match(spec.p.join(''), /先に動く技.*発動しない/);
});

test('スピードスターは30%未満で先制技の直後に動き、知らせは1回', () => {
  for (const roll of [0.299, 0.3]) {
    const { a, b, x } = setup();
    const guard = { charId: id, stats: { ...a.stats } };
    const s = createBattle([guard, guard], [{ charId: x.charId, stats: x.stats }]);
    s.units[1].mp = 20;
    const { events } = resolveTurn(s, {
      [a.id]: { skill: 1, target: x.id }, [b.id]: { skill: 2, target: a.id }, [x.id]: { skill: 0, target: a.id },
    }, () => roll);
    assert.deepEqual(events.filter(e => e.type === 'action').map(e => e.actor),
      roll < 0.3 ? [b.id, a.id, x.id] : [b.id, x.id, a.id]);
    assert.equal(events.filter(e => e.trait === 'speedStar').length, Number(roll < 0.3));
  }
});

test('守備職人は全体攻撃だけを軽減する', () => {
  const c = setup(), { a, x } = c;
  applySkill(c, x, attack, a.id);
  applySkill(c, x, { ...attack, target: 'enemyAll' });
  assert.deepEqual(hits(c, x).filter(e => e.target === a.id).map(e => e.amount),
    [1, 0.7].map(m => strike(c, x, a, 60, m).amount));
});

test('盗塁は強化をランダムに1つだけ移し、弱体とほかの強化を残す', () => {
  for (const roll of [0, 0.99]) {
    const c = setup(), { a, x } = c;
    const mods = [1.2, 0.8, 1.4].map(mult => ({ stat: 'atk', mult, turns: 2 }));
    x.mods = [...mods];
    c.rng = () => roll;
    c.left = { [c.b.id]: 1 };
    applySkill(c, a, skills[0], x.id);
    assert.deepEqual(c.b.mods, [mods[roll ? 2 : 0]]);
    assert.deepEqual(a.mods, []);
    assert.ok(formatEvent(c.events.at(-1), c.state, 'A').text.includes(c.b.name));
    assert.deepEqual(x.mods, roll ? mods.slice(0, 2) : mods.slice(1));
    assert.equal(hits(c, a).length, 0);
  }
});

test('盗塁は強化がなければ威力100で攻撃し味方の攻撃を上げる', () => {
  const c = setup(), { a, b, x } = c;
  a.hp = 100;
  const damage = strike(c, a, x, 100).amount;
  c.left = { [b.id]: 1 };
  applySkill(c, a, skills[0], x.id);
  assert.equal(a.hp, 100);
  assert.equal(1000 - x.hp, damage);
  assert.deepEqual(b.mods, [{ stat: 'atk', mult: 1.3, turns: 2 }]);
});

test('盗塁は自分を除く実効攻撃の最大、同値なら先頭、単独なら自分に渡す', () => {
  const c = setup(), { a, b, x } = c;
  const other = { ...b, id: 'A2', stats: { ...b.stats, atk: 80 }, mods: [] };
  c.state.units.splice(2, 0, other);
  a.stats.atk = 300;
  b.stats.atk = 100;
  for (const [mult, recipient] of [[1.5, other], [1.25, b], [1, a]]) {
    if (recipient === a) b.alive = other.alive = false;
    other.mods = [{ stat: 'atk', mult, turns: 2 }];
    x.mods = [{ stat: 'def', mult: 1.3, turns: 1 }];
    applySkill(c, a, skills[0], x.id);
    assert.equal(recipient.mods.at(-1).stat, 'def');
  }
});

test('壁当ては前ターンのヒット数＋1回、最大3回。継続ダメージは含めない', () => {
  const c = setup(), { a, x } = c;
  for (const [incoming, expected] of [[1, 1], [3, 2], [0, 3], [0, 1]]) {
    c.events = [];
    if (incoming) applySkill(c, x, { ...attack, hits: incoming }, a.id);
    applySkill(c, a, skills[1], x.id);
    assert.equal(hits(c, a).length, expected);
    a.dots = [{ kind: 'poison', dmg: 10, turns: 1, from: x.id }];
    endOfTurn(c);
  }
});

test('ファインプレーは自分・味方の攻撃ダメージだけを1ターン軽減し、3回で選択不可', () => {
  const c = setup(), { state, a, b, x } = c;
  for (const t of [a, b, a]) {
    a.mp = a.stats.mp;
    assert.ok(canUseSkill(a, 2, state));
    t.dots = [{ kind: 'poison', dmg: 20, turns: 1, from: x.id }];
    applySkill(c, a, skills[2], t.id);
    const before = t.hp;
    applySkill(c, x, attack, t.id);
    endOfTurn(c);
    assert.equal(before - t.hp, strike(c, x, t, 60, 0.3).amount + 20);
    applySkill(c, x, attack, t.id);
    assert.equal(hits(c, x).at(-1).amount, strike(c, x, t, 60).amount);
  }
  assert.equal(canUseSkill(a, 2, state), false);
  const invalid = { [a.id]: { skill: 2, target: b.id } };
  assert.equal(normalizeCommands(state, invalid, rng)[a.id].skill, 0);
  assert.equal(skillOptions(state, createPicker(state, 'A'))[2].enabled, false);
  a.hp = 100;
  for (const smart of [0, 1]) assert.notEqual(cpuCommands(state, 'A', rng, { smart })[a.id].skill, 2);
});

test('逆転満塁ホームランはHP30%以下で威力180から300に変わる', () => {
  const c = setup(), { a, x } = c;
  for (const [hp, power] of [[301, 180], [300, 300], [1, 300]]) {
    a.hp = hp;
    applySkill(c, a, skills[3]);
    assert.equal(hits(c, a).at(-1).amount, strike(c, a, x, power).amount);
  }
});

test('必殺の連携ボーナスは味方全員の攻撃を1.2倍にする', () => {
  const { state, a, b, x } = setup();
  a.gauge = a.gaugeMax;
  b.gauge = b.gaugeMax;
  const { events } = resolveTurn(state, {
    [a.id]: { skill: 3 }, [b.id]: { skill: 3 }, [x.id]: { skill: 0, target: a.id },
  }, rng);
  const bonus = events.find(e => e.type === 'comboBonus' && e.unit === a.id);
  assert.equal(bonus.text, '味方全体の攻撃 ×1.2');
  const boosts = events.slice(events.indexOf(bonus)).filter(e => e.type === 'mod' && e.stat === 'atk' && e.mult === 1.2);
  assert.deepEqual(boosts.map(e => e.unit), [a.id, b.id]);
});

test('やまぐちピックアップは日本時間の12/31から1/3まで', () => {
  const open = time => banners(Date.parse(time + '+09:00')).some(b => b.id === 'pu-yamaguchi' && b.pickup === id);
  assert.ok(!open('2026-12-30T23:59:59'));
  assert.ok(open('2026-12-31T00:00:00'));
  assert.ok(open('2027-01-03T23:59:59'));
  assert.ok(!open('2027-01-04T00:00:00'));
});

test('盗塁は攻撃が最も高い味方に渡し、もう動いていたら残りターンを1つ足す。攻撃の強化は重ねがけできる', () => {
  const c = setup(), { a, b, x } = c;
  const other = { ...b, id: 'A2', stats: { ...b.stats, atk: 50 }, mods: [] };
  c.state.units.splice(2, 0, other);
  b.stats.atk = 200;
  c.left = { [other.id]: 1, [b.id]: 1 };
  applySkill(c, a, skills[0], x.id);
  assert.deepEqual(b.mods, [{ stat: 'atk', mult: 1.3, turns: 2 }]);
  c.left = { [other.id]: 1, [b.id]: 0 };
  applySkill(c, a, skills[0], x.id);
  assert.deepEqual(b.mods, [{ stat: 'atk', mult: 1.3, turns: 2 }, { stat: 'atk', mult: 1.3, turns: 3 }]);
  assert.deepEqual(other.mods, []);
});
