import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcDamage } from '../src/battle/damage.js';
import { addGauge } from '../src/battle/effects.js';
import { createBattle } from '../src/battle/state.js';
import { BALANCE } from '../src/data/balance.js';
import { CHARACTERS } from '../src/data/characters.js';
import { fightersOf } from '../src/game/teams.js';
import { defenseOf, validDefense } from '../src/game/friends.js';
import { powerOf, powerOfStats } from '../src/game/power.js';
import { knownFighter } from '../src/net/host.js';
import { maxStatsOf, maxStatsWithDeep, STAT_KEYS } from '../src/game/growth.js';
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

test('深層あり: fighter と防衛編成に 0 でない効果だけが載り、戦闘力が上がる', () => {
  const o = own({ deep: SP('dmgUp') });
  const s = { ...newSave(), roster: { [ID]: o, 'ogata-sr': own(), 'kazuma-sr': own() }, teams: [[ID, 'ogata-sr', 'kazuma-sr']], activeTeam: 0 };
  assert.deepEqual(fightersOf(s, [ID])[0].deep, { dmgUp: 0.08 });
  assert.deepEqual(defenseOf(s).fighters[0].deep, { dmgUp: 0.08 });
  assert.ok(powerOf(ID, o) > powerOf(ID, own()));
  assert.equal(validDefense(defenseOf(s)), true);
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

test('ずる判定: 深層ぶんまでのステータスは通し、超えたら・効果が大きすぎたらはじく', () => {
  const md = maxStatsWithDeep(ID);
  assert.equal(knownFighter({ charId: ID, stats: { ...md } }), true);
  assert.equal(knownFighter({ charId: ID, stats: { ...md, atk: md.atk + 5 } }), false);
  const m = maxStatsOf(ID);
  assert.ok(STAT_KEYS.some(k => md[k] > m[k]));
  const base = { charId: ID, stats: { ...CHARACTERS[ID].base } };
  assert.equal(knownFighter({ ...base, deep: { dmgUp: 0.16 } }), true);
  assert.equal(knownFighter({ ...base, deep: { dmgUp: 0.17 } }), false);
  assert.equal(knownFighter({ ...base, deep: { dmgUp: -0.1 } }), false);
  assert.equal(knownFighter({ ...base, deep: { nope: 0.01 } }), false);
  assert.equal(knownFighter({ ...base, deep: 'x' }), false);
});

test('ずる判定: 特別なマスは 2 つなので、効果を 3 種類以上・合わせて 2 マス分を超えて持つことはできない', () => {
  const base = { charId: ID, stats: { ...CHARACTERS[ID].base } };
  assert.equal(knownFighter({ ...base, deep: { dmgUp: 0.08, crit: 0.08 } }), true);
  assert.equal(knownFighter({ ...base, deep: { dmgUp: 0.03, crit: 0.05, gauge: 0.1 } }), false);
  assert.equal(knownFighter({ ...base, deep: { dmgUp: 0.16, crit: 0.03 } }), false);
});
