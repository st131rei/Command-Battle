import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcDamage } from '../src/battle/damage.js';
import { addGauge } from '../src/battle/effects.js';
import { createBattle } from '../src/battle/state.js';
import { BALANCE } from '../src/data/balance.js';
import { CHARACTERS } from '../src/data/characters.js';
import { fightersOf, onlineFightersOf } from '../src/game/teams.js';
import { defenseOf, validDefense } from '../src/game/friends.js';
import { powerOf, powerOfStats } from '../src/game/power.js';
import { knownFighter } from '../src/net/host.js';
import { maxStatsOf, statsOf } from '../src/game/growth.js';
import { newSave } from '../src/game/save.js';
import { unit, seq } from './helpers.js';

const own = (o = {}) => ({ awaken: 0, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 }, ...o });
const ID = 'nakata-sr';
const SP = (kind, rank = 'SSR') => [null, null, null, null, null, null, null, null, { rank, kind }, null];

test('深層なし: fighter・防衛編成に deep が付かず、戦闘力も今と同じ', () => {
  const s = { ...newSave(), roster: { [ID]: own(), 'ogata-sr': own(), 'kazuma-sr': own() }, teams: [[ID, 'ogata-sr', 'kazuma-sr']], activeTeam: 0 };
  for (const f of fightersOf(s, [ID])) assert.equal('deep' in f, false);
  for (const f of defenseOf(s).fighters) assert.equal('deep' in f, false);
  assert.equal(powerOf(ID, own()), powerOfStats(ID, fightersOf(s, [ID])[0].stats));
});

test('深層あり: CPU戦などの fighter には 0 でない効果だけが載り、戦闘力が上がる', () => {
  const o = own({ deep: SP('dmgUp') });
  const s = { ...newSave(), roster: { [ID]: o, 'ogata-sr': own(), 'kazuma-sr': own() }, teams: [[ID, 'ogata-sr', 'kazuma-sr']], activeTeam: 0 };
  assert.deepEqual(fightersOf(s, [ID])[0].deep, { dmgUp: 0.08 });
  assert.ok(powerOf(ID, o) > powerOf(ID, own()));
});

// オンライン対戦(部屋・フレンドのリアルタイム・フレンドの防衛編成)では深層解放を使わない(2026-12-17 ユーザー指示)
const ALL_SSR = [...Array(8)].map(() => ({ rank: 'SSR', stat: 'atk' })).concat([{ rank: 'SSR', kind: 'dmgUp' }, { rank: 'SSR', kind: 'crit' }]);
test('オンライン: 深層解放のステータス%も特別な効果も乗らない', () => {
  const o = own({ deep: ALL_SSR, awaken: 2 });
  const s = { ...newSave(), roster: { [ID]: o, 'ogata-sr': own(), 'kazuma-sr': own() }, teams: [[ID, 'ogata-sr', 'kazuma-sr']], activeTeam: 0 };
  const plain = statsOf(ID, own({ awaken: 2 }));
  assert.ok(fightersOf(s, [ID])[0].stats.atk > plain.atk);
  const [f] = onlineFightersOf(s, [ID]);
  assert.deepEqual(f.stats, plain);
  assert.equal('deep' in f, false);
  const d = defenseOf(s);
  assert.deepEqual(d.fighters[0].stats, plain);
  assert.equal('deep' in d.fighters[0], false);
  assert.equal(validDefense(d), true);
});

test('与ダメージアップ・被ダメージダウンは最後に掛かる', () => {
  const r = () => seq(0.99, 0.99);
  const base = calcDamage(unit({ stats: { atk: 1000 } }), unit(), 100, r()).amount;
  const up = calcDamage(unit({ stats: { atk: 1000 }, deep: { dmgUp: 0.08 } }), unit(), 100, r()).amount;
  const down = calcDamage(unit({ stats: { atk: 1000 } }), unit({ deep: { dmgDown: 0.08 } }), 100, r()).amount;
  assert.ok(Math.abs(up / base - 1.08) < 0.01, `${up}/${base}`);
  assert.ok(Math.abs(down / base - 0.92) < 0.01, `${down}/${base}`);
});

test('会心率アップは上限 50% の上に足す', () => {
  const big = unit({ stats: { foc: 9999, atk: 100 }, deep: { crit: 0.08 } });
  assert.equal(calcDamage(big, unit(), 100, seq(0.55, 0.5)).crit, true);
  assert.equal(calcDamage(unit({ stats: { foc: 9999, atk: 100 } }), unit(), 100, seq(0.55, 0.5)).crit, false);
});

test('開始時の MP は足され、最大を超えない。ゲージはたまりやすい', () => {
  const st = { ...CHARACTERS[ID].base };
  const b = createBattle([{ charId: ID, stats: st, deep: { mpStart: 0.3 } }, { charId: ID, stats: st, deep: { mpStart: 0.9 } }, { charId: ID, stats: st }], [{ charId: ID, stats: st }, { charId: ID, stats: st }, { charId: ID, stats: st }]);
  assert.equal(b.units[0].mp, Math.floor(st.mp * (BALANCE.mpStart + 0.3)));
  assert.equal(b.units[1].mp, st.mp);
  assert.equal(b.units[2].mp, Math.floor(st.mp * BALANCE.mpStart));
  const ctx = { events: [] };
  const u = b.units[0]; u.deep.gauge = 0.3;
  addGauge(ctx, u, 10);
  assert.equal(u.gauge, 13);
  const v = b.units[2]; addGauge(ctx, v, 15);
  assert.equal(v.gauge, 15);
});

test('ずる判定: オンラインでは深層ぶんのステータスも特別な効果も通さない', () => {
  const m = maxStatsOf(ID);
  assert.equal(knownFighter({ charId: ID, stats: { ...m } }), true);
  assert.equal(knownFighter({ charId: ID, stats: { ...m, atk: m.atk + 5 } }), false);
  const base = { charId: ID, stats: { ...CHARACTERS[ID].base } };
  assert.equal(knownFighter({ ...base, deep: { dmgUp: 0.03 } }), false);
  assert.equal(knownFighter({ ...base, deep: {} }), false);
  assert.equal(knownFighter({ ...base, deep: 'x' }), false);
});
