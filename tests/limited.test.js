import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollOne, rateTable, banners, pull, PICKUP_SHARE } from '../src/game/gacha.js';
import { EVENTS, DAY, jst } from '../src/data/events.js';
import { seq } from './helpers.js';
import { makeRng } from '../src/battle/rng.js';
import { newSave } from '../src/game/save.js';
import { buildCpuTeam } from '../src/game/cpu.js';
import { randomTeam, teamError } from '../src/game/teams.js';
import { knownFighter } from '../src/game/fighter-check.js';
import { CHARACTERS } from '../src/data/characters.js';
import { PROTOCOL } from '../src/net/protocol.js';

const EV = { ...EVENTS[0], start: jst(2026, 12, 20) };
const LTD = { pickup: 'sugai-ssr-w1', srPickup: 'kinpara-sr-w1', srShare: 0.3 };

test('限定ガチャ: SSR の半分が限定すがい、SR の3割が限定きんぱら', () => {
  assert.equal(rollOne(seq(0, 0.49), LTD).charId, 'sugai-ssr-w1');
  assert.notEqual(rollOne(seq(0, 0.5, 0), LTD).charId, 'sugai-ssr-w1');
  assert.equal(CHARACTERS[rollOne(seq(0, 0.5, 0), LTD).charId].rank, 'SSR');
  assert.equal(rollOne(seq(0.05, 0.29), LTD).charId, 'kinpara-sr-w1');
  assert.equal(CHARACTERS[rollOne(seq(0.05, 0.3, 0), LTD).charId].rank, 'SR');
  assert.notEqual(rollOne(seq(0.05, 0.3, 0), LTD).charId, 'kinpara-sr-w1');
  const t = rateTable('sugai-ssr-w1', 'kinpara-sr-w1', 0.3).normal;
  const r = id => t.chars.find(c => c.id === id).rate;
  assert.ok(Math.abs(r('sugai-ssr-w1') - 3 * PICKUP_SHARE) < 1e-9);
  assert.ok(Math.abs(r('kinpara-sr-w1') - 10 * 0.3) < 1e-9);
  const sum = t.chars.reduce((a, c) => a + c.rate, 0) + t.candy;
  assert.ok(Math.abs(sum - 100) < 1e-9);
});

test('限定キャラは恒常ガチャ・通常のピックアップの提供割合に出ない', () => {
  for (const p of [null, 'nakata-ssr']) {
    const ids = rateTable(p).normal.chars.map(c => c.id);
    assert.ok(!ids.includes('sugai-ssr-w1') && !ids.includes('kinpara-sr-w1'));
  }
  const rng = makeRng(3);
  for (let i = 0; i < 3000; i++) { const r = rollOne(rng); if (r.kind === 'char') assert.ok(!CHARACTERS[r.charId].limited); }
});

test('限定ガチャは開催中だけ一番左に出る(交換所だけの期間には出ない)', () => {
  const list = [EV];
  assert.equal(banners(EV.start - 1, list)[0].id, 'pickup');
  const b = banners(EV.start + DAY, list);
  assert.equal(b[0].id, 'limited');
  assert.equal(b[0].pickup, 'sugai-ssr-w1');
  assert.equal(b[0].srPickup, 'kinpara-sr-w1');
  assert.equal(b[0].until.getTime(), EV.start + 5 * DAY - 60 * 1000);
  assert.deepEqual(b.map(x => x.id), ['limited', 'bd-naoto', 'pickup', 'standard']);
  assert.ok(!banners(EV.start + 5 * DAY, list).some(x => x.id === 'limited'));
});

test('限定ガチャで引くと手持ちに入る', () => {
  const r = pull({ ...newSave(), stones: 10 }, 1, seq(0, 0.1), LTD);
  assert.deepEqual(r.results, [{ kind: 'new', charId: 'sugai-ssr-w1' }]);
  assert.ok(r.save.roster['sugai-ssr-w1']);
});

test('限定キャラ: CPU のランダムな相手・編成なしのランダムに出ない。同じ友人とは組めない。オンラインでは通る', () => {
  const rng = makeRng(9);
  for (let i = 0; i < 300; i++) {
    for (const f of buildCpuTeam(3000 + (i % 7) * 400, rng)) assert.ok(!CHARACTERS[f.charId].limited);
    for (const id of randomTeam(rng)) assert.ok(!CHARACTERS[id].limited);
  }
  const own = { roster: Object.fromEntries(['sugai-ssr', 'sugai-ssr-w1', 'kinpara-sr', 'kinpara-sr-w1', 'nakata-sr'].map(id => [id, {}])) };
  assert.match(teamError(own, ['sugai-ssr', 'sugai-ssr-w1', 'nakata-sr']), /同じ友人/);
  assert.match(teamError(own, ['kinpara-sr', 'kinpara-sr-w1', 'nakata-sr']), /同じ友人/);
  assert.equal(teamError(own, ['sugai-ssr-w1', 'kinpara-sr-w1', 'nakata-sr']), null);
  assert.ok(knownFighter({ charId: 'sugai-ssr-w1', stats: { ...CHARACTERS['sugai-ssr-w1'].base } }));
  assert.ok(!knownFighter({ charId: 'boss-w1', stats: { ...CHARACTERS['boss-w1'].base } }));
  assert.equal(PROTOCOL, 10);
});

// 限定キャラは別の声(2026-12-17 ユーザー指示): assets/voice/<友人>-<イベント id>/。恒常キャラは今まで通り友人のフォルダ
test('限定キャラの声: 限定は <友人>-w1 のフォルダ、恒常は友人のフォルダ', async () => {
  const { createBattle } = await import('../src/battle/state.js');
  assert.equal(CHARACTERS['sugai-ssr-w1'].voice, 'sugai-w1');
  assert.equal(CHARACTERS['kinpara-sr-w1'].voice, 'kinpara-w1');
  assert.equal(CHARACTERS['sugai-ssr'].voice, undefined);
  const st = id => ({ ...CHARACTERS[id].base });
  const b = createBattle([{ charId: 'sugai-ssr-w1', stats: st('sugai-ssr-w1') }, { charId: 'kinpara-sr-w1', stats: st('kinpara-sr-w1') }, { charId: 'nakata-sr', stats: st('nakata-sr') }],
    [{ charId: 'ogata-sr', stats: st('ogata-sr') }, { charId: 'kazuma-sr', stats: st('kazuma-sr') }, { charId: 'naoto-sr', stats: st('naoto-sr') }]);
  const { voiceOf } = await import('../src/data/characters.js');
  assert.equal(voiceOf(b.units[0]), 'sugai-w1');
  assert.equal(voiceOf(b.units[1]), 'kinpara-w1');
  assert.equal(voiceOf(b.units[2]), 'nakata');
});

test('なおと誕生日ガチャは日本時間の12月20日から22日まで。SSRの半分がなおと', () => {
  const start = jst(2026, 12, 20), end = jst(2026, 12, 23);
  const find = now => banners(now).find(b => b.id === 'bd-naoto');
  assert.equal(find(start - 1), undefined);
  assert.equal(find(end), undefined);
  const b = find(start);
  assert.equal(find(end - 1).until.getTime(), end - 60000);
  assert.equal(b.pickup, 'naoto-ssr-bd');
  assert.equal(b.main, b.pickup);
  assert.equal(b.ev, undefined);
  assert.equal(b.srPickup, undefined);
  const roll = r => { const draws = [0, r, 0]; return rollOne(() => draws.shift(), b); };
  assert.equal(roll(0.49999).charId, b.pickup);
  assert.notEqual(roll(0.5).charId, b.pickup);
  const table = rateTable(b.pickup, b.srPickup, b.srShare);
  assert.equal(table.normal.SSR, 3);
  assert.equal(table.normal.chars.find(c => c.id === b.pickup).rate, 1.5);
  // 10回引くはウルスラパック(1%)の分だけ上がる。ピックアップは SSR の半分のまま
  for (const t of [table.ten, table.tenth]) assert.ok(Math.abs(t.chars.find(c => c.id === b.pickup).rate - t.SSR / 2) < 1e-9);
  for (const t of [table.normal, table.ten, table.tenth]) {
    assert.ok(Math.abs(t.chars.reduce((sum, c) => sum + c.rate, t.candy) - 100) < 1e-9);
  }
});
