import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, getUnit } from '../src/battle/state.js';
import { resolveTurn } from '../src/battle/turn.js';
import { makeRng } from '../src/battle/rng.js';
import { fighter } from './helpers.js';
import { formatEvent } from '../src/ui/log.js';
import { buildTimeline } from '../src/ui/timeline.js';

const team = () => [fighter(), fighter(), fighter()];
const idle = () => ({});   // 全員 技1(未選択は技1で自動行動)

test('強敵戦: Fighter の hp で始まりの HP を決められる(最大 HP は stats.hp のまま)', () => {
  const boss = { ...fighter(), hp: 100 };
  const s = createBattle(team(), [boss]);
  const b = getUnit(s, 'B0');
  assert.equal(b.hp, 100);
  assert.equal(b.stats.hp, boss.stats.hp);
  // 最大より多い・おかしな値は最大(満タン)
  assert.equal(getUnit(createBattle(team(), [{ ...fighter(), hp: 99999 }]), 'B0').hp, fighter().stats.hp);
  assert.equal(getUnit(createBattle(team(), [{ ...fighter(), hp: -5 }]), 'B0').hp, fighter().stats.hp);
  assert.equal(getUnit(createBattle(team(), [{ ...fighter(), hp: 'x' }]), 'B0').hp, fighter().stats.hp);
});

test('強敵戦: opts が無ければ state の形は今と同じ', () => {
  const s = createBattle(team(), team());
  assert.deepEqual(Object.keys(s), ['turn', 'units', 'winner']);
});

test('強敵戦: lastTurn で最終ターンを変え、raid なら判定せず時間切れ(B の勝ち扱い)', () => {
  const big = { ...fighter(), stats: { ...fighter().stats, hp: 999999 } };
  let s = createBattle(team(), [big], { lastTurn: 2, raid: true });
  s = resolveTurn(s, idle(), makeRng(1)).state;
  assert.equal(s.winner, null);
  const r = resolveTurn(s, idle(), makeRng(2));
  assert.equal(r.state.winner, 'B');
  assert.ok(r.events.some(e => e.type === 'timeUp'));
  assert.ok(!r.events.some(e => e.type === 'judge'));
  assert.deepEqual(r.events.at(-1), { type: 'end', winner: 'B' });
  assert.equal(formatEvent({ type: 'timeUp' }, r.state, 'A').text, '時間切れ！');
});

test('強敵戦: raid でない lastTurn は普段どおり判定する', () => {
  const big = { ...fighter(), stats: { ...fighter().stats, hp: 999999 } };
  let s = createBattle(team(), [big], { lastTurn: 1 });
  const r = resolveTurn(s, idle(), makeRng(1));
  assert.ok(r.events.some(e => e.type === 'judge'));
});

test('強敵戦: 強敵が倒れたら A の勝ち', () => {
  const weak = { ...fighter(), hp: 1 };
  const s = createBattle(team(), [weak], { lastTurn: 10, raid: true });
  const r = resolveTurn(s, { A0: { skill: 0, target: 'B0' } }, makeRng(1));
  assert.equal(r.state.winner, 'A');
});

test('強敵戦: 時間切れは画面の真ん中に出る', () => {
  const big = { ...fighter(), stats: { ...fighter().stats, hp: 999999 } };
  const s = createBattle(team(), [big], { lastTurn: 1, raid: true });
  const r = resolveTurn(s, idle(), makeRng(1));
  const beats = buildTimeline(r.events, s, 'A');
  assert.ok(beats.some(b => (b.fx || []).some(f => f.type === 'banner' && f.text === '時間切れ！')));
});

test('強敵戦: 強敵と味方が同時に全滅したら、強敵を倒した A の勝ち(引き分けにしない)', () => {
  // 全員の HP を 1 にして、終わりの継続ダメージで両方倒れる形
  const s = createBattle(team(), [{ ...fighter(), hp: 1 }], { lastTurn: 10, raid: true });
  for (const u of s.units) { u.hp = 1; u.dots.push({ kind: 'poison', dmg: 50, turns: 2, from: u.side === 'A' ? 'B0' : 'A0' }); }
  const guardAll = st => Object.fromEntries(st.units.map(u => [u.id, { skill: 1, target: u.id }]));   // 全員かばう(攻撃しない)
  const r = resolveTurn(s, guardAll(s), makeRng(1));
  assert.ok(!r.state.units.some(u => u.alive));
  assert.equal(r.state.winner, 'A');
  // 普段の対戦は今までどおり引き分け
  const t = createBattle(team(), team());
  for (const u of t.units) { u.hp = 1; u.dots.push({ kind: 'poison', dmg: 50, turns: 2, from: u.side === 'A' ? 'B0' : 'A0' }); }
  assert.equal(resolveTurn(t, guardAll(t), makeRng(1)).state.winner, 'draw');
});
