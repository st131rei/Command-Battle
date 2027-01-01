import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skillSummary, describeSkill, traitInfo } from '../src/ui/describe.js';
import { formatEvent, formatGroup } from '../src/ui/log.js';
import { buildTimeline, iconsOf } from '../src/ui/timeline.js';
import { cpuCommands } from '../src/battle/ai.js';
import { getUnit } from '../src/battle/state.js';
import { CHARACTERS } from '../src/data/characters.js';
import { battle } from './helpers.js';

test('状態マークは能力と向きごとに最長ターンと重複数を表示する', () => {
  assert.deepEqual(iconsOf({ mods: [
    { stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'atk', mult: .8, turns: 3 },
    { stat: 'atk', mult: 1.1, turns: 1 }, { stat: 'def', mult: 1.1, turns: 1 },
    { stat: 'atk', mult: .9, turns: 4 },
  ] }), [
    { label: '攻', arrow: '▲2', sub: '×2', cls: 'up' },
    { label: '攻', arrow: '▼4', sub: '×2', cls: 'down' },
    { label: '防', arrow: '▲1', sub: '', cls: 'up' },
  ]);
});

test('マーキングと残り香は別の丸に数を表示する', () => {
  const marks = [{ turns: 1 }, { keep: true }, { turns: 3 }];
  assert.deepEqual(iconsOf({ marks }), [
    { label: '🐾', arrow: '3', sub: '×2', cls: 'mark' },
    { label: '🐾', arrow: '香', sub: '×1', cls: 'mark' },
  ]);
  assert.deepEqual(iconsOf({ marks, alive: false }), []);
});


// 継続ダメージまわりの調整の説明・記録・演出・CPU(docs/superpowers/specs/2026-12-16-anti-dot-balance-design.md)
const C = CHARACTERS;

test('説明: 乾杯・発勁・触媒・死ぬ気でかばう・カフェインチャージ・劇薬', () => {
  assert.equal(describeSkill(C['matsumura-ssr'].skills[2]).split('。')[0], '味方全体のHPを最大の8%回復し、毒・やけどの効果量を半減する(重ねがけ不可)');
  assert.equal(skillSummary(C['matsumura-ssr'].skills[2]).split(' ')[0], '味方全体・HP8%回復・毒やけど半減');
  assert.equal(describeSkill(C['matsumura-ssr'].skills[1]), '敵1体に威力130の攻撃。相手の防御の半分を無視する');
  assert.equal(skillSummary(C['matsumura-ssr'].skills[1]), '敵1体・威力130・防御半分無視');
  assert.equal(describeSkill(C['usukura-ssr'].skills[2]), '敵1体に継続ダメージをもう1回与える');
  assert.equal(skillSummary(C['usukura-ssr'].skills[2]), '敵1体・継続ダメージをもう1回');
  assert.equal(describeSkill(C['ogata-ssr'].skills[1]), 'このターン、他の味方への単体攻撃と全体攻撃(毒などの技も)を代わりに受ける。受けるダメージは1.2倍。この技は誰よりも先に動く');
  assert.equal(skillSummary(C['ogata-ssr'].skills[1]), '最初に動いて味方を全体攻撃からもかばう');
  assert.ok(describeSkill(C['nakata-ssr'].skills[2]).endsWith('。3回使うとカフェイン中毒(自分が2ターン回復無効。中毒のあいだに使うと中毒が1ターン延びる)'));
  assert.equal(describeSkill(C['usukura-ssr'].skills[3].combo.also[0]), '敵全体の継続ダメージを1ターン長く続かせる');
});

test('特性: 予習済み・乗り換え上手', () => {
  assert.deepEqual(traitInfo('prepared'), { name: '予習済み', text: '試合開始時、味方全員の必殺ゲージが+20' });
  assert.deepEqual(traitInfo('transfer'), { name: '乗り換え上手', text: 'ターンの始めに、自分の弱体か回復無効をランダムに1つ解く' });
  assert.equal(traitInfo('decoy'), null);
});

test('記録: 半減・長引く・カフェイン・中毒・乗り換え上手', () => {
  const s = battle([{ charId: 'nakata-ssr' }, { charId: 'usukura-ssr' }, {}]);
  const f = e => formatEvent(e, s, 'A').text;
  assert.equal(f({ type: 'soften', unit: 'A2', dots: [] }), '仮Bの毒・やけどの効果量が半減した');
  assert.equal(f({ type: 'extend', unit: 'B0', dots: [] }), '相手の仮Bの継続ダメージが長引いた');
  assert.equal(f({ type: 'caffeine', unit: 'A0', count: 2 }), 'なかたのカフェイン 2/3');
  assert.equal(f({ type: 'caffeine', unit: 'A0', count: 0, addicted: true }), 'なかたはカフェイン中毒になった');
  assert.equal(f({ type: 'caffeine', unit: 'A0', count: 0, addicted: true, extended: true }), 'なかたのカフェイン中毒が長引いた');
  assert.equal(f({ type: 'trait', unit: 'A1', trait: 'transfer', removed: { stat: 'spd', mult: 0.8 }, mods: [], healBlock: 0 }), 'うすくらの特性:乗り換え上手 素早さダウンを解いた');
  assert.equal(f({ type: 'trait', unit: 'A1', trait: 'transfer', removed: 'healBlock', mods: [], healBlock: 0 }), 'うすくらの特性:乗り換え上手 回復無効を解いた');
  assert.equal(formatGroup([{ type: 'soften', unit: 'A1', dots: [] }, { type: 'soften', unit: 'A2', dots: [] }], s, 'A').text, '味方2人の毒・やけどの効果量が半減した');
});

test('演出: 半減・長引くは継続ダメージ、カフェインは数、乗り換え上手は弱体と回復無効を更新', () => {
  const s = battle();
  const dots = [{ kind: 'poison', dmg: 25, turns: 2, from: 'B0', halved: true }];
  const patches = ev => buildTimeline([ev], s, 'A').flatMap(b => b.patch);
  assert.deepEqual(patches({ type: 'soften', unit: 'A1', dots }), [{ unit: 'A1', set: { dots } }]);
  assert.deepEqual(patches({ type: 'extend', unit: 'B1', dots }), [{ unit: 'B1', set: { dots } }]);
  assert.deepEqual(patches({ type: 'caffeine', unit: 'A0', count: 2 }), [{ unit: 'A0', set: { caffeine: 2, addicted: false } }]);
  assert.deepEqual(patches({ type: 'trait', unit: 'A0', trait: 'transfer', removed: 'healBlock', mods: [], healBlock: 0 }), [{ unit: 'A0', set: { mods: [], healBlock: 0 } }]);
});

test('札のマーク: カフェインがたまっていれば「カ n/3」', () => {
  assert.deepEqual(iconsOf({ mods: [], dots: [], healBlock: 0, caffeine: 2 }).at(-1), { label: 'カ', arrow: '', sub: '2/3', cls: 'caffeine' });
  assert.equal(iconsOf({ mods: [], dots: [], healBlock: 0, caffeine: 0 }).length, 0);
});

test('CPU: 触媒は継続ダメージの多い敵を狙う', () => {
  const s = battle([{ charId: 'usukura-ssr', stats: { mp: 999 } }, {}, {}]);
  const u = getUnit(s, 'A0'); u.mp = 999;
  getUnit(s, 'B1').dots = [{ kind: 'shock', dmg: 300, turns: 3, from: 'A0' }, { kind: 'poison', dmg: 300, turns: 3, from: 'A0' }];
  const cmd = cpuCommands(s, 'A', () => 0.5, { smart: 1 }).A0;
  assert.deepEqual(cmd, { skill: 2, target: 'B1' });
});

test('ルールブック: 遊べるキャラが持たない特性「浄化」は載せない', async () => {
  const { rulebook } = await import('../src/ui/rulebook.js');
  const all = rulebook().flatMap(c => c.blocks.flatMap(b => [b.h, ...b.p])).join('\n');
  assert.ok(!all.includes('浄化'));
  assert.ok(all.includes('乗り換え上手') && all.includes('予習済み'));
});

test('BAN と自分宛ての荷物も、ほかの状態と同じ丸に並べる', () => {
  const unit = { id: 'A0', mods: [], dots: [], healBlock: 0, ban: { skill: '闘気', turns: 3 } };
  const shown = { turn: 4, parcels: [{ from: 'B0', to: 'A0', due: 6 }, { from: 'B0', to: 'A0', due: 5 }, { from: 'B0', to: 'A1', due: 5 }] };
  assert.deepEqual(iconsOf(unit, shown), [
    { label: '封', arrow: '3', sub: '', cls: 'ban' },
    { label: '📦', arrow: '1', sub: '×2', cls: 'parcel' },
  ]);
  assert.deepEqual(iconsOf({ ...unit, ban: undefined }), []);
});
