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

test('必殺技も通常の技と同じく素早さ順で処理される(遅い必殺技は速い通常の技の後)', () => {
  const s = battle([spd(10), spd(5), spd(8)], [{ stats: { hp: 99999, spd: 100 } }, { stats: { hp: 99999, spd: 90 } }, { stats: { hp: 99999, spd: 80 } }]);
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B0' }, A1: { skill: 3, target: 'B0' } }, mid);
  assert.deepEqual(actions(events).map(e => [e.actor, e.skillIndex]),
    [['B0', 0], ['B1', 0], ['B2', 0], ['A0', 3], ['A2', 0], ['A1', 3]]);
});

test('間に通常の技が挟まっても、同じ側の2発目の必殺技は連携になる', () => {
  const mids = [{ stats: { hp: 99999, spd: 70 } }, { stats: { hp: 99999, spd: 60 } }, { stats: { hp: 99999, spd: 40 } }];
  const s = battle([spd(100), spd(50), spd(90)], mids);
  full(s, 'A0', 'A1');
  const { events } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' } }, mid);
  assert.deepEqual(actions(events).map(e => e.actor), ['A0', 'A2', 'B0', 'B1', 'A1', 'B2']);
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
