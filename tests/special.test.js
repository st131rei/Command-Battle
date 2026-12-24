import { test } from 'node:test';
import assert from 'node:assert/strict';
import { banners } from '../src/game/gacha.js';
import { resolveTurn } from '../src/battle/turn.js';
import { getUnit } from '../src/battle/state.js';
import { battle, spd } from './helpers.js';

test('おがたピックアップガチャは日本時間の12/24から12/31まで', () => {
  const start = Date.parse('2026-12-24T00:00:00+09:00');
  const end = Date.parse('2027-01-01T00:00:00+09:00');
  const find = now => banners(now).find(b => b.id === 'pu-ogata');
  assert.equal(find(start - 1), undefined);
  assert.equal(find(start).pickup, 'ogata-ssr-post');
  assert.equal(find(start).main, 'ogata-ssr-post');
  assert.equal(find(end - 1).until.getTime(), end - 60000);
  assert.equal(find(end), undefined);
});

test('まつむらピックアップガチャは日本時間の12/24から12/31まで', () => {
  const start = Date.parse('2026-12-24T00:00:00+09:00');
  const end = Date.parse('2027-01-01T00:00:00+09:00');
  const find = now => banners(now).find(b => b.id === 'pu-matsumura');
  assert.equal(find(start - 1), undefined);
  assert.equal(find(start).pickup, 'matsumura-ssr-dog');
  assert.equal(find(end - 1).until.getTime(), end - 60000);
  assert.equal(find(end), undefined);
});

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
  assert.deepEqual(c, { type: 'combo', side: 'A', count: 2 });
});

test('ゲージ不足の必殺技は技1になる', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B0' } }, mid);
  assert.equal(actions(events).find(e => e.actor === 'A0').skillIndex, 0);
});

test('連携しても必殺技のダメージは変わらない(人数による倍率はない)', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  full(s, 'A0', 'A1', 'A2');
  const alone = resolveTurn(s, { ...bGuard, A1: { skill: 3, target: 'B1' } }, mid).events;
  const all = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 3, target: 'B1' }, A2: { skill: 3, target: 'B1' } }, mid).events;
  const c = all.find(e => e.type === 'combo');
  assert.deepEqual(c, { type: 'combo', side: 'A', count: 3 });
  assert.ok(all.indexOf(c) < all.findIndex(e => e.type === 'action' && e.actor === 'A0'));
  assert.equal(dmg(all, 'A1')[0], dmg(alone, 'A1')[0]);
});

test('相手側の必殺技は連携に数えない', () => {
  const s = battle([spd(100), spd(90), spd(80)], [spd(95), spd(20), spd(10)]);
  full(s, 'A0', 'B0');
  const { events } = resolveTurn(s, { A0: { skill: 3, target: 'B1' }, B0: { skill: 3, target: 'A1' } }, mid);
  assert.ok(!events.some(e => e.type === 'combo'));
});

const bonusOf = (events, unit) => events.find(e => e.type === 'comboBonus' && e.unit === unit);
const defDown = (state, id) => getUnit(state, id).mods.some(m => m.stat === 'def' && m.mult === 0.8);

test('連携ボーナス: 連携で撃った必殺技には、そのキャラの連携ボーナスが付く', () => {
  const s = battle([{ charId: 'p1-ssr', stats: { spd: 100 } }, spd(90), spd(80)], tank);
  full(s, 'A0', 'A1');
  const r = resolveTurn(s, { ...bGuard, A0: { skill: 3 }, A1: { skill: 3, target: 'B1' } }, mid);
  assert.deepEqual(bonusOf(r.events, 'A0'), { type: 'comboBonus', unit: 'A0', text: '敵全体の防御 ×0.8' });
  for (const id of ['B0', 'B1', 'B2']) assert.ok(defDown(r.state, id), id);
  assert.equal(bonusOf(r.events, 'A1'), undefined);   // 連携ボーナスのないキャラ
  assert.ok(!r.events.some(e => e.type === 'friendship' || e.type === 'synergy'));
});

test('連携ボーナス: 1人で撃った必殺技には付かない', () => {
  const s = battle([{ charId: 'p1-ssr', stats: { spd: 100 } }, spd(90), spd(80)], tank);
  full(s, 'A0');
  const r = resolveTurn(s, { ...bGuard, A0: { skill: 3 } }, mid);
  assert.equal(bonusOf(r.events, 'A0'), undefined);
  assert.ok(!defDown(r.state, 'B0'));
});

test('連携ボーナス: 誕生日なおと以外の遊べるキャラは全員、必殺技に連携ボーナスを持つ', async () => {
  const { CHARACTERS, playableIds } = await import('../src/data/characters.js');
  for (const id of playableIds()) {
    const c = CHARACTERS[id].skills[3].combo;
    if (id === 'naoto-ssr-bd') { assert.equal(c, undefined); continue; }
    // ドッグトレーナーの連携は追加効果ではなく技の中身を変える(patch)
    assert.ok(c && typeof c.text === 'string' && c.text && Array.isArray(c.also) && (c.also.length || c.patch), id);
  }
});

test('必殺技を撃つとゲージが0に戻る(その行動のぶん +15 だけ溜まる)', () => {
  const s = battle([spd(100), spd(90), spd(80)], tank);
  full(s, 'A0');
  const { state } = resolveTurn(s, { ...bGuard, A0: { skill: 3, target: 'B1' }, A1: { skill: 1 }, A2: { skill: 1 } }, mid);
  assert.equal(getUnit(state, 'A0').gauge, 15);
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

test('見直し: 連携は、撃つ前に倒れた仲間を数えない', async () => {
  const { createBattle } = await import('../src/battle/state.js');
  const { resolveTurn } = await import('../src/battle/turn.js');
  const { makeRng } = await import('../src/battle/rng.js');
  const { CHARACTERS } = await import('../src/data/characters.js');
  const f = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
  const st = createBattle([f('kinpara-sr'), f('kazuma-sr'), f('kazuma-sr')], [f('sugai-ssr'), f('kazuma-sr'), f('kazuma-sr')]);
  st.units[0].hp = 1; st.units[0].gauge = 80; st.units[1].gauge = 80;
  const r = resolveTurn(st, { A0: { skill: 3, target: 'B0' }, A1: { skill: 3 }, B0: { skill: 0, target: 'A0' } }, makeRng(1));
  // A0 は撃つ前に倒れ、A1 だけが撃つ: 連携にはならない
  const fainted = r.events.findIndex(e => e.type === 'faint' && e.unit === 'A0');
  assert.ok(fainted >= 0);
  assert.ok(!r.events.slice(0, fainted).some(e => e.type === 'action' && e.actor === 'A0'));
  assert.ok(r.events.some(e => e.type === 'action' && e.actor === 'A1' && e.skillIndex === 3));
  assert.ok(!r.events.some(e => e.type === 'combo' && e.side === 'A'));
});
