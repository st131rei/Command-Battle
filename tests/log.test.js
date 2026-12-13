import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatEvent } from '../src/ui/log.js';
import { battle } from './helpers.js';

// A 側: 仮A(p1-ssr), 仮B(p2-sr), 仮C(p3-ssr) / B 側: 仮B(p2-sr) ×3
const s = battle([{ charId: 'p1-ssr' }, {}, { charId: 'p3-ssr' }]);
const f = (e, side = 'A') => formatEvent(e, s, side);

test('action: 自分側は名前だけ、相手側は「相手の」', () => {
  assert.deepEqual(f({ type: 'action', actor: 'A0', skillIndex: 0, name: '仮パンチ' }), { text: '仮Aの「仮パンチ」!', kind: 'action' });
  assert.deepEqual(f({ type: 'action', actor: 'B0', skillIndex: 0, name: '仮タックル' }), { text: '相手の仮Bの「仮タックル」!', kind: 'action' });
});

test('視点を B にすると A 側に「相手の」が付く', () => {
  assert.equal(f({ type: 'action', actor: 'A0', skillIndex: 0, name: '仮パンチ' }, 'B').text, '相手の仮Aの「仮パンチ」!');
});

test('damage: 通常・会心(属性の表示は無い)', () => {
  const d = (crit, elem) => f({ type: 'damage', actor: 'A0', target: 'B1', amount: 42, crit, elem, hp: 10 });
  assert.deepEqual(d(false, 1), { text: '相手の仮Bに 42 ダメージ', kind: 'damage' });
  assert.deepEqual(d(true, 1), { text: '会心! 相手の仮Bに 42 ダメージ', kind: 'crit' });
  assert.equal(d(false, 1.3).text, '相手の仮Bに 42 ダメージ');
});

test('faint', () => {
  assert.deepEqual(f({ type: 'faint', unit: 'A1' }), { text: '仮Bは倒れた', kind: 'bad' });
});

test('gauge・retarget は表示しない', () => {
  assert.equal(f({ type: 'gauge', unit: 'A0', value: 20 }), null);
  assert.equal(f({ type: 'retarget', actor: 'A0', from: 'B0', to: 'B1' }), null);
});

test('mod: 上がった / 下がった', () => {
  assert.deepEqual(f({ type: 'mod', unit: 'A1', stat: 'atk', mult: 1.2, turns: 2 }), { text: '仮Bの攻撃力が上がった', kind: 'good' });
  assert.deepEqual(f({ type: 'mod', unit: 'B0', stat: 'def', mult: 0.7, turns: 2 }), { text: '相手の仮Bの防御力が下がった', kind: 'bad' });
  assert.equal(f({ type: 'mod', unit: 'A1', stat: 'spd', mult: 0.8, turns: 2 }).text, '仮Bの素早さが下がった');
  assert.equal(f({ type: 'mod', unit: 'A1', stat: 'foc', mult: 1.1, turns: 2 }).text, '仮Bの集中力が上がった');
});

test('miss / status / poison', () => {
  assert.deepEqual(f({ type: 'miss', actor: 'A0', target: 'B0' }), { text: '相手の仮Bには効かなかった', kind: 'info' });
  assert.deepEqual(f({ type: 'status', unit: 'B0', status: 'poison', turns: 3 }), { text: '相手の仮Bは毒になった', kind: 'bad' });
  assert.deepEqual(f({ type: 'dot', unit: 'A0', kind: 'poison', amount: 46, hp: 100 }), { text: '仮Aは毒で 46 ダメージ', kind: 'bad' });
  assert.deepEqual(f({ type: 'status', unit: 'B0', status: 'burn', turns: 2 }), { text: '相手の仮Bはやけどになった', kind: 'bad' });
  assert.deepEqual(f({ type: 'dot', unit: 'A0', kind: 'devour', amount: 9, hp: 100 }), { text: '仮Aは食撃で 9 ダメージ', kind: 'bad' });
});

test('cover / counter / stance', () => {
  assert.deepEqual(f({ type: 'cover', guard: 'A1', for: 'A0' }), { text: '仮Bが仮Aをかばった', kind: 'info' });
  assert.deepEqual(f({ type: 'counter', unit: 'B0', target: 'A0' }), { text: '相手の仮Bの反撃!', kind: 'action' });
  assert.deepEqual(f({ type: 'stance', unit: 'A1', stance: 'guard' }), { text: '仮Bは味方をかばう構え', kind: 'info' });
  assert.deepEqual(f({ type: 'stance', unit: 'A1', stance: 'counter' }), { text: '仮Bは反撃の構え', kind: 'info' });
});

test('combo / friendship', () => {
  assert.deepEqual(f({ type: 'combo', side: 'A', count: 2, mult: 1.2 }), { text: '連携! ×1.2', kind: 'combo' });
  assert.deepEqual(f({ type: 'friendship', units: ['A0', 'A1'], name: '仮・友情アタック' }), { text: '友情技「仮・友情アタック」!', kind: 'friendship' });
});

test('trait の知らせ', () => {
  assert.deepEqual(f({ type: 'trait', unit: 'A0', trait: 'reviveOnce', hp: 138 }), { text: '仮Aは立ち上がった!', kind: 'trait' });
  assert.equal(f({ type: 'trait', unit: 'B0', trait: 'poisonImmune' }).text, '相手の仮Bは毒を受けつけない');
  assert.equal(f({ type: 'trait', unit: 'B0', trait: 'counterChance' }).text, '相手の仮Bの特性:反撃');
  assert.equal(f({ type: 'trait', unit: 'A2', trait: 'anchor' }).text, '仮Cの特性:アンカー(最後に全力で動く)');
  assert.equal(f({ type: 'trait', unit: 'A2', trait: 'holyLight' }).text, '仮Cの特性:聖なる光! もう一度');
  assert.equal(f({ type: 'trait', unit: 'A2', trait: 'small' }).text, '仮Cの特性:スモール! もう一度動く');
});

test('end は視点で変わる', () => {
  assert.deepEqual(f({ type: 'end', winner: 'A' }), { text: '勝利!', kind: 'end' });
  assert.deepEqual(f({ type: 'end', winner: 'A' }, 'B'), { text: '敗北…', kind: 'end' });
  assert.deepEqual(f({ type: 'end', winner: 'draw' }), { text: '引き分け', kind: 'end' });
});

test('未知の type は null', () => {
  assert.equal(f({ type: 'teleport', unit: 'A0' }), null);
});

test('連携・友情技は相手側なら「相手の」が付く', () => {
  assert.equal(f({ type: 'combo', side: 'B', count: 2, mult: 1.2 }).text, '相手の連携! ×1.2');
  assert.equal(f({ type: 'friendship', units: ['B0', 'B1'], name: '友' }).text, '相手の友情技「友」!');
  assert.equal(f({ type: 'combo', side: 'B', count: 2, mult: 1.2 }, 'B').text, '連携! ×1.2');
});
