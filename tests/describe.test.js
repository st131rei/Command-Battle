import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TARGET_LABEL, skillSummary, describeSkill, traitInfo, statLines } from '../src/ui/describe.js';
import { CHARACTERS } from '../src/data/characters.js';
import { unit } from './helpers.js';

test('索敵とBANの説明', () => {
  const skills = CHARACTERS['kinpara-ssr-bd'].skills;
  for (const sk of skills) {
    assert.match(skillSummary(sk), /索敵/);
    assert.match(describeSkill(sk), /索敵/);
  }
  assert.match(describeSkill(skills[1]), /3ターン/);
  assert.match(describeSkill(skills[2]), /30/);
});

// characters.js と同じ形の技
const atk = (name, power, target = 'enemy', mp = 0, also) => ({ name, kind: 'attack', target, power, mp, ...(also ? { also } : {}) });
const heal = (name, target, ratio, mp = 0, more = {}) => ({ name, kind: 'heal', target, ratio, mp, ...more });
const buff = (name, target, stat, mult, mp = 0, turns = 2) => ({ name, kind: 'buff', target, stat, mult, turns, mp });
const debuff = (name, target, stat, mult, chance, mp = 0, turns = 2) => ({ name, kind: 'debuff', target, stat, mult, turns, chance, mp });
const poison = (name, target, chance, mp = 0) => ({ name, kind: 'poison', target, chance, mp });

test('TARGET_LABEL', () => {
  assert.deepEqual(TARGET_LABEL, { enemy: '敵1体', enemyAll: '敵全体', ally: '味方1体', allyDown: '戦闘不能の味方1体', allyAll: '味方全体', self: '自分' });
});

test('skillSummary', () => {
  assert.equal(skillSummary(atk('x', 150)), '敵1体・威力150');
  assert.equal(skillSummary(heal('x', 'allyAll', 0.35, 0, { cure: true })), '味方全体・HP35%回復・治療');
  assert.equal(skillSummary(buff('x', 'allyAll', 'atk', 1.2)), '味方全体・攻撃×1.2');
  assert.equal(skillSummary(debuff('x', 'enemy', 'def', 0.7, 0.6)), '敵1体・防御×0.7・60%');
  assert.equal(skillSummary(poison('x', 'enemy', 0.6)), '敵1体・毒60%');
  assert.equal(skillSummary({ name: 'x', kind: 'guard', target: 'self', mp: 10 }), '味方をかばう');
  assert.equal(skillSummary({ name: 'x', kind: 'counter', target: 'self', mp: 10 }), '反撃の構え');
  assert.equal(skillSummary({ name: 'x', kind: 'gauge', target: 'ally', amount: 30 }), '味方1体・ゲージ+30');
  assert.equal(skillSummary(atk('x', 170, 'enemyAll', 0, [heal('y', 'self', 0.25)])), '敵全体・威力170 +回復');
});

test('describeSkill', () => {
  assert.equal(describeSkill(atk('x', 150)), '敵1体に威力150の攻撃');
  assert.equal(describeSkill(debuff('x', 'enemy', 'def', 0.7, 0.6)), '敵1体の防御を0.7倍にする(2ターン・基本確率60%)');
  assert.equal(describeSkill({ name: 'x', kind: 'guard', target: 'self', mp: 10 }), 'このターン、他の味方とアレンへの単体攻撃(毒などの技も)を代わりに受ける');
  assert.equal(describeSkill({ name: 'x', kind: 'counter', target: 'self', mp: 10 }), 'このターン、単体攻撃を受けたら威力60で反撃');
  assert.equal(describeSkill(heal('x', 'allyAll', 0.5, 0, { cure: true, also: [buff('y', 'allyAll', 'def', 1.2)] })),
    '味方全体のHPを最大の50%回復し、継続ダメージを治す。味方全体の防御を1.2倍にする(2ターン)');
  assert.equal(describeSkill({ ...poison('x', 'enemy', 0.6), power: 80 }), '敵1体に威力80の攻撃。毒にする(3ターン、毎ターンかけた人の攻撃×0.5のダメージ・重ねがけできる・基本確率60%)');
  assert.equal(describeSkill({ name: 'x', kind: 'gauge', target: 'ally', amount: 30 }), '味方1体の必殺ゲージを30増やす');
});

test('traitInfo', () => {
  assert.deepEqual(traitInfo('reviveOnce'), { name: '一度だけ復活', text: '一度だけ、倒れてもHP30%で立ち上がる' });
  assert.equal(traitInfo('counterChance').text, '単体攻撃を受けると20%の確率で反撃する');
  assert.equal(traitInfo('regen').text, 'ターンの終わりにHPを最大の4%回復する');
  assert.ok(traitInfo('tough').text && traitInfo('poisonImmune').text);
  assert.equal(traitInfo(null), null);
});

test('statLines: 重なった倍率を掛け合わせる', () => {
  const u = unit({ stats: { atk: 100, def: 80, spd: 50, foc: 10 }, mods: [{ stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'atk', mult: 0.7, turns: 1 }] });
  assert.deepEqual(statLines(u)[0], { key: 'atk', label: '攻撃', base: 100, now: 84, mods: [{ mult: 1.2, turns: 2 }, { mult: 0.7, turns: 1 }] });
  assert.deepEqual(statLines(u).map(l => l.label), ['攻撃', '防御', '速さ', '集中']);
  assert.deepEqual(statLines(u)[1], { key: 'def', label: '防御', base: 80, now: 80, mods: [] });
});

test('全キャラの全技で説明と要約が空でなく、undefined や NaN を含まない', () => {
  const all = [...Object.values(CHARACTERS).flatMap(c => c.skills)];
  for (const sk of all) {
    for (const txt of [describeSkill(sk), skillSummary(sk)]) {
      assert.ok(txt && !/undefined|NaN|null/.test(txt), `${sk.name}: ${txt}`);
    }
  }
  for (const c of Object.values(CHARACTERS)) if (c.trait) assert.ok(traitInfo(c.trait), c.id);
});

test('確率は実際のバトルと同じく 10〜95% に収めて出す', () => {
  assert.equal(skillSummary(debuff('x', 'enemy', 'def', 0.7, 1)), '敵1体・防御×0.7・95%');
  assert.equal(describeSkill(poison('x', 'enemy', 1)), '敵1体を毒にする(3ターン、毎ターンかけた人の攻撃×0.5のダメージ・重ねがけできる・基本確率95%)');
  assert.equal(skillSummary(poison('x', 'enemy', 0.05)), '敵1体・毒10%');
});

test('statLines: 索敵の個数と倍率も防御と集中の内訳に出す', () => {
  const u = { stats: { hp: 100, mp: 10, atk: 100, def: 100, spd: 100, foc: 100 }, mods: [{ stat: 'def', mult: 0.8, turns: 1 }], spots: [{ turns: 3 }, { turns: 3 }, { turns: 2 }] };
  const [, def, spd, foc] = statLines(u);
  assert.deepEqual(def.mods, [{ mult: 0.8, turns: 1 }, { name: '索敵', mult: 0.85, count: 3 }]);
  assert.equal(def.now, Math.round(100 * 0.8 * 0.85 ** 3));
  assert.deepEqual(foc.mods, [{ name: '索敵', mult: 0.85, count: 3 }]);
  assert.deepEqual(spd.mods, []);
});
