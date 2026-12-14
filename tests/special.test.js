import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { getUnit } from '../src/battle/state.js';
import { battle, spd } from './helpers.js';

const mid = () => 0.5;   // 会心なし・乱数幅固定
const tank = [{ stats: { hp: 99999, spd: 30 } }, { stats: { hp: 99999, spd: 20 } }, { stats: { hp: 99999, spd: 10 } }];
const full = (s, ...ids) => ids.forEach(id => { const u = getUnit(s, id); u.gauge = u.gaugeMax; });
const bGuard = { B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } };
const actions = events => events.filter(e => e.type === 'action');
const dmg = (events, actor) => events.filter(e => e.type === 'damage' && e.actor === actor).map(e => e.amount);

test('連携: 必殺技は、必殺を出すキャラのうち一番早いキャラの番にまとめて撃つ(遅い必殺技も繰り上がる)', () => {
  const s = battle([spd(10), spd(5), spd(8)], [{ stats: { hp: 99999, spd: 100 } }, { stats: { hp: 99999, spd: 90 } }, { stats: { hp: 99999, spd: 80 } }]);
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B0' }, A1: { skill: 3, target: 'B0' } }, mid);
  assert.deepEqual(actions(events).map(e => [e.actor, e.skillIndex]),
    [['B0', 0], ['B1', 0], ['B2', 0], ['A0', 3], ['A1', 3], ['A2', 0]]);
});

test('連携: 間に速い通常の技のキャラがいても、必殺技は一番早い必殺のキャラの番に続けて撃つ', () => {
  const mids = [{ stats: { hp: 99999, spd: 70 } }, { stats: { hp: 99999, spd: 60 } }, { stats: { hp: 99999, spd: 40 } }];
  const s = battle([spd(100), spd(50), spd(90)], mids);
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' } }, mid);
  assert.deepEqual(actions(events).map(e => e.actor), ['A0', 'A1', 'A2', 'B0', 'B1', 'B2']);
  const c = events.find(e => e.type === 'combo');
  assert.deepEqual(c, { type: 'combo', side: 'A', count: 2, mult: 1.2 });
});

test('ゲージ不足の必殺技は技1になる', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B0' } }, mid);
  assert.equal(actions(events).find(e => e.actor === 'A0').skillIndex, 0);
});

test('同じ側の2人が必殺技 → combo イベント、2発目のダメージが単独より大きい', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  full(s, 'A0', 'A1');
  const alone = resolveTurn(s, { ...bGuard, A1: { skill: 3, target: 'B1' } }, mid).events;
  const both = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' } }, mid).events;
  const c = both.find(e => e.type === 'combo');
  assert.deepEqual(c, { type: 'combo', side: 'A', count: 2, mult: 1.2 });
  assert.ok(both.indexOf(c) < both.findIndex(e => e.type === 'action' && e.actor === 'A1'));
  const ratio = dmg(both, 'A1')[0] / dmg(alone, 'A1')[0];
  assert.ok(Math.abs(ratio - 1.2) < 0.02, `ratio ${ratio}`);
});

test('3人で連携すると 1.3倍', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  full(s, 'A0', 'A1', 'A2');
  const alone = resolveTurn(s, { ...bGuard, A2: { skill: 3, target: 'B1' } }, mid).events;
  const all = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' }, A2: { skill: 3, target: 'B1' } }, mid).events;
  assert.ok(all.some(e => e.type === 'combo' && e.count === 3 && e.mult === 1.3));
  const ratio = dmg(all, 'A2')[0] / dmg(alone, 'A2')[0];
  assert.ok(Math.abs(ratio - 1.3) < 0.02, `ratio ${ratio}`);
});

test('相手側の必殺技は連携に数えない', () => {
  const s = battle([spd(100), spd(90), spd(80)], [spd(95), spd(20), spd(10)]);
  full(s, 'A0', 'B0');
  const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B1' }, B0: { skill: 3, target: 'A1' } }, mid);
  assert.ok(!events.some(e => e.type === 'combo'));
});

test('友情ペアが同じターンに必殺技 → 2発目が友情技に変わる', () => {
  const s = battle([{ charId: 'p1-ssr', stats: { spd: 100 } }, spd(90), spd(80)], tank);
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' } }, mid);
  const f = events.find(e => e.type === 'friendship');
  assert.deepEqual(f, { type: 'friendship', units: ['A0', 'A1'], name: '仮・友情アタック' });
  const a1 = actions(events).find(e => e.actor === 'A1');
  assert.equal(a1.name, '仮・友情アタック');
  assert.deepEqual(events.filter(e => e.type === 'damage' && e.actor === 'A1').map(e => e.target).sort(), ['B0', 'B1', 'B2']);
  assert.ok(events.some(e => e.type === 'combo' && e.count === 2));
});

test('友情ペアでない2人は友情技にならない(連携のみ)', () => {
  const s = battle([spd(100), { charId: 'p3-ssr', stats: { spd: 90 } }, spd(80)], tank);
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' } }, mid);
  assert.ok(!events.some(e => e.type === 'friendship'));
  assert.ok(events.some(e => e.type === 'combo'));
});

test('必殺技を撃つとゲージが0に戻る(その行動のぶん +15 だけ溜まる)', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  full(s, 'A0');
  const { state } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 1 }, A2: { skill: 1 } }, mid);
  assert.equal(getUnit(state, 'A0').gauge, 15);
});

import { FRIENDSHIPS } from '../src/data/characters.js';

test('友情技の対象の種類が元の必殺技と違っても、ちゃんと当たる', () => {
  const saved = FRIENDSHIPS[0].skill;
  FRIENDSHIPS[0].skill = { name: '単体友情', kind: 'attack', target: 'enemy', power: 200, mp: 0 };
  try {
    // A0 = p2-sr(単体の必殺)が先、A1 = p1-ssr(全体の必殺 → target null)が2発目
    const s = battle([spd(100), { charId: 'p1-ssr', stats: { spd: 90 } }, spd(80)], tank);
    full(s, 'A0', 'A1');
    const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3 } }, mid);
    assert.ok(events.some(e => e.type === 'friendship'));
    assert.equal(events.filter(e => e.type === 'damage' && e.actor === 'A1').length, 1);
  } finally {
    FRIENDSHIPS[0].skill = saved;
  }
});

test('連携: 一番早い必殺のキャラが番の前に倒れても、残りは次に早い必殺のキャラの番にまとめて撃つ', () => {
  const s = battle([spd(10), spd(50), spd(40)], [{ stats: { hp: 99999, spd: 100 } }, { stats: { hp: 99999, spd: 20 } }, { stats: { hp: 99999, spd: 5 } }]);
  full(s, 'A0', 'A1', 'A2');
  getUnit(s, 'A1').alive = false; getUnit(s, 'A1').hp = 0;
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B0' }, A1: { skill: 3, target: 'B0' }, A2: { skill: 3, target: 'B0' } }, mid);
  assert.deepEqual(actions(events).map(e => e.actor), ['B0', 'A2', 'A0', 'B1', 'B2']);
});

test('連携: アンカーで最後を選んだキャラの必殺技は最後のまま(連携の人数には入る)', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  full(s, 'A0', 'A1');
  getUnit(s, 'A0').trait2 = 'anchor';
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B0', anchor: true }, A1: { skill: 3, target: 'B0' } }, mid);
  const order = actions(events).map(e => e.actor);
  assert.equal(order.at(-1), 'A0');
  assert.ok(order.indexOf('A1') < order.indexOf('A2'));   // A1 は自分の番(A2 より早い)
  assert.equal(events.filter(e => e.type === 'combo').every(e => e.count === 2), true);
});

test('見直し: 連携の倍率は、撃つ前に倒れた仲間を数えない', async () => {
  const { createBattle } = await import('../src/battle/state.js');
  const { resolveTurn } = await import('../src/battle/turn.js');
  const { makeRng } = await import('../src/battle/rng.js');
  const { CHARACTERS } = await import('../src/data/characters.js');
  const f = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
  const st = createBattle([f('kinpara-sr'), f('kazuma-sr'), f('kazuma-sr')], [f('sugai-ssr'), f('kazuma-sr'), f('kazuma-sr')]);
  st.units[0].hp = 1; st.units[0].gauge = 80; st.units[1].gauge = 80;
  const r = resolveTurn(st, { A0: { skill: 3, target: 'B0' }, A1: { skill: 3 }, B0: { skill: 0, target: 'A0' } }, makeRng(1));
  // A0 は撃つ前に倒れ、A1 だけが撃つ: 連携(×1.2)にはならない
  const fainted = r.events.findIndex(e => e.type === 'faint' && e.unit === 'A0');
  assert.ok(fainted >= 0);
  assert.ok(!r.events.slice(0, fainted).some(e => e.type === 'action' && e.actor === 'A0'));
  assert.ok(r.events.some(e => e.type === 'action' && e.actor === 'A1' && e.skillIndex === 3));
  assert.ok(!r.events.some(e => e.type === 'combo' && e.side === 'A'));
});
