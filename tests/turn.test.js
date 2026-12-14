import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTurn } from '../src/battle/turn.js';
import { getUnit } from '../src/battle/state.js';
import { makeRng } from '../src/battle/rng.js';
import { battle, spd } from './helpers.js';

const fast = [spd(100), spd(90), spd(80)];
const slow = [spd(30), spd(20), spd(10)];
const actors = events => events.filter(e => e.type === 'action').map(e => e.actor);

test('攻撃でHPが減り、damage イベントが出る', () => {
  const s = battle(fast, slow);
  const { state, events } = resolveTurn(s, { A0: { skill: 0, target: 'B0' } }, makeRng(1));
  const d = events.find(e => e.type === 'damage' && e.actor === 'A0');
  assert.equal(d.target, 'B0');
  assert.ok(d.amount > 0);
  assert.equal(getUnit(state, 'B0').hp <= getUnit(s, 'B0').hp - d.amount, true);
  assert.equal(state.turn, 2);
});

test('通常の技のイベント順が素早さ順', () => {
  const s = battle([spd(100), spd(50), spd(80)], [spd(90), spd(60), spd(70)]);
  const { events } = resolveTurn(s, {}, makeRng(1));
  assert.deepEqual(actors(events), ['A0', 'B0', 'A2', 'B2', 'B1', 'A1']);
});

test('全体攻撃は生きている敵全員に当たる', () => {
  const s = battle([{ charId: 'p1-ssr', stats: { spd: 100 } }, ...slow.slice(1)], slow);
  getUnit(s, 'B2').alive = false; getUnit(s, 'B2').hp = 0;
  const { events } = resolveTurn(s, { A0: { skill: 2 } }, makeRng(1));
  const hit = events.filter(e => e.type === 'damage' && e.actor === 'A0').map(e => e.target).sort();
  assert.deepEqual(hit, ['B0', 'B1']);
});

test('対象が先に倒れたら別の生存敵に移す(retarget)', () => {
  const s = battle(fast, slow);
  getUnit(s, 'B0').hp = 1;
  const { events } = resolveTurn(s, { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' } }, makeRng(1));
  const r = events.find(e => e.type === 'retarget');
  assert.deepEqual({ actor: r.actor, from: r.from }, { actor: 'A1', from: 'B0' });
  const d = events.find(e => e.type === 'damage' && e.actor === 'A1');
  assert.match(d.target, /^B[12]$/);
  assert.equal(d.target, r.to);
});

test('倒れたキャラは行動しない', () => {
  const s = battle(fast, slow);
  getUnit(s, 'B0').hp = 1;
  const { events } = resolveTurn(s, { A0: { skill: 0, target: 'B0' } }, makeRng(1));
  assert.ok(events.some(e => e.type === 'faint' && e.unit === 'B0'));
  assert.ok(!actors(events).includes('B0'));
});

test('相手が全滅したら残りの行動を捨て、winner が決まる', () => {
  const s = battle(fast, slow);
  for (const id of ['B0', 'B1', 'B2']) getUnit(s, id).hp = 1;
  const { state, events } = resolveTurn(s, {
    A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B1' }, A2: { skill: 0, target: 'B2' },
  }, makeRng(1));
  assert.equal(state.winner, 'A');
  assert.deepEqual(events.at(-1), { type: 'end', winner: 'A' });
  assert.equal(events.filter(e => e.type === 'end').length, 1);
  assert.deepEqual(actors(events), ['A0', 'A1', 'A2']);
});

test('ゲージ: 技を使う(行動)+15、被弾 +10', () => {
  const s = battle(fast, slow);
  const { state } = resolveTurn(s, { A0: { skill: 0, target: 'B0' }, A1: { skill: 2, target: 'A0' }, A2: { skill: 1 }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A0' }, B2: { skill: 0, target: 'A0' } }, makeRng(1));
  // A0: 攻撃 +15。B1・B2 の攻撃は A2 がかばうので被弾なし
  assert.equal(getUnit(state, 'A0').gauge, 15);
  assert.equal(getUnit(state, 'A1').gauge, 15);       // 味方の強化も行動 +15(B0 の攻撃は A2 がかばう)
  assert.equal(getUnit(state, 'A2').gauge, 15 + 10 * 3);  // かばう +15、代わりに3回受ける
  assert.equal(getUnit(state, 'B0').gauge, 10 + 15);  // A0 から被弾 +10、攻撃 +15
});

test('ゲージ: 全体攻撃でも行動のぶんは1回だけ +15', () => {
  const s = battle([{ charId: 'p1-ssr' }, {}, {}], slow);
  const { state } = resolveTurn(s, { A0: { skill: 2 }, A1: { skill: 1 }, A2: { skill: 1 }, B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } }, makeRng(1));
  assert.equal(getUnit(state, 'A0').gauge, 15);
});

test('ゲージ: 敵を倒すと行動の +15 に加えて +15、上限で止まる', () => {
  const s = battle(fast, slow);
  getUnit(s, 'B0').hp = 1;
  getUnit(s, 'A1').gauge = 75;
  const { state } = resolveTurn(s, { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B1' }, A2: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } }, makeRng(1));
  assert.equal(getUnit(state, 'A0').gauge, 30);
  assert.equal(getUnit(state, 'A1').gauge, 80);
});

test('とどめのゲージ増加量は通常の攻撃より大きい', () => {
  const s1 = battle(fast, slow), s2 = battle(fast, slow);
  getUnit(s2, 'B0').hp = 1;
  const only = { A0: { skill: 0, target: 'B0' } };
  // B 側は A1 を狙わせ、A0 の被弾を避ける
  const bCmd = { B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  const g1 = getUnit(resolveTurn(s1, { ...only, ...bCmd }, makeRng(1)).state, 'A0').gauge;
  const g2 = getUnit(resolveTurn(s2, { ...only, ...bCmd }, makeRng(1)).state, 'A0').gauge;
  assert.equal(g1, 15);
  assert.equal(g2, 30);
});

test('MP を消費する', () => {
  const s = battle([{ charId: 'p1-ssr', stats: { spd: 100 } }, ...fast.slice(1)], slow);
  const { state } = resolveTurn(s, { A0: { skill: 1, target: 'B0' } }, makeRng(1));
  assert.equal(getUnit(state, 'A0').mp, Math.min(getUnit(s, 'A0').stats.mp, getUnit(s, 'A0').mp - 10 + 10));   // ターンの終わりに +10
});

test('入力の state を書き換えない', () => {
  const s = battle(fast, slow);
  const before = JSON.stringify(s);
  resolveTurn(s, { A0: { skill: 0, target: 'B0' } }, makeRng(1));
  assert.equal(JSON.stringify(s), before);
});

test('決着後の state を渡すと何もしない', () => {
  const s = { ...battle(fast, slow), winner: 'A' };
  const { state, events } = resolveTurn(s, {}, makeRng(1));
  assert.deepEqual(events, []);
  assert.deepEqual(state, s);
});

test('damage イベントの hp は受けた側の残りHP', () => {
  const s = battle(fast, slow);
  const quietB = { B0: { skill: 1 }, B1: { skill: 1 }, B2: { skill: 1 } };
  const { state, events } = resolveTurn(s, { ...quietB, A0: { skill: 0, target: 'B1' }, A1: { skill: 1 }, A2: { skill: 1 } }, makeRng(1));
  const d = events.find(e => e.type === 'damage' && e.actor === 'A0');
  assert.equal(d.hp, getUnit(state, d.target).hp);
});

test('必殺技を撃つと gauge 0 のイベントが action の直後に出る', () => {
  const s = battle(fast, slow);
  getUnit(s, 'A0').gauge = 80;
  const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B0' } }, makeRng(1));
  const i = events.findIndex(e => e.type === 'action' && e.actor === 'A0');
  assert.deepEqual(events[i + 1], { type: 'gauge', unit: 'A0', value: 0 });
});

test('action イベントに消費後の MP が載る', () => {
  const s = battle([{ charId: 'p1-ssr' }, {}, {}]);
  const { events } = resolveTurn(s, { A0: { skill: 1, target: 'B0' } }, makeRng(1));
  const a = events.find(e => e.type === 'action' && e.actor === 'A0');
  assert.equal(a.mp, s.units[0].mp - 10);
});
