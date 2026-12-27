import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teamError, setTeam, setActive, teamsOf, activeTeam, fightersOf } from '../src/game/teams.js';
import { newSave, newOwned } from '../src/game/save.js';
import { statsOf, feedCandy, levelOf } from '../src/game/growth.js';

const owning = (...ids) => ({ ...newSave(), roster: Object.fromEntries(ids.map(id => [id, newOwned()])) });
const all = owning('p1-sr', 'p1-ssr', 'p2-sr', 'p2-ssr', 'p3-sr', 'p3-ssr');

test('teamError: 正しい編成は null', () => {
  assert.equal(teamError(all, ['p1-sr', 'p2-ssr', 'p3-sr']), null);
});

test('teamError: 3人でない・同じキャラ・同じ友人・持っていない', () => {
  assert.equal(teamError(all, ['p1-sr', 'p2-ssr']), '3人選んでください');
  assert.equal(teamError(all, null), '3人選んでください');
  assert.equal(teamError(all, ['p1-sr', 'p1-sr', 'p2-sr']), '同じキャラは入れられません');
  assert.equal(teamError(all, ['p1-sr', 'p1-ssr', 'p2-sr']), '同じ友人の SR と SSR は一緒に入れられません');
  assert.equal(teamError(owning('p1-sr', 'p2-sr'), ['p1-sr', 'p2-sr', 'p3-sr']), '持っていないキャラがいます');
  assert.equal(teamError({ ...all, roster: { ...all.roster, zz: newOwned() } }, ['p1-sr', 'p2-sr', 'zz']), '持っていないキャラがいます');
  assert.equal(teamError(all, ['p1-sr', 'p2-sr', 3]), '持っていないキャラがいます');
});

test('setTeam: 正しければ保存、無効なら同じ save', () => {
  const s = setTeam(all, 1, ['p1-sr', 'p2-ssr', 'p3-sr']);
  assert.deepEqual(teamsOf(s), [null, ['p1-sr', 'p2-ssr', 'p3-sr'], null]);
  assert.equal(setTeam(all, 0, ['p1-sr', 'p1-ssr', 'p2-sr']), all);
  assert.equal(setTeam(all, 3, ['p1-sr', 'p2-ssr', 'p3-sr']), all);
  assert.deepEqual(all.teams, []);
});

test('teamsOf: 壊れた枠は null', () => {
  const s = { ...all, teams: [123, ['p1-sr', 'p1-ssr', 'p2-sr'], ['p1-sr', 'p2-sr', 'p3-sr'], ['p1-sr', 'p2-sr', 'p3-ssr']] };
  assert.deepEqual(teamsOf(s), [null, null, ['p1-sr', 'p2-sr', 'p3-sr']]);
  assert.deepEqual(teamsOf({ ...all, teams: 'x' }), [null, null, null]);
});

test('使う編成: 選んだ枠、無効なら null', () => {
  let s = setTeam(all, 2, ['p1-sr', 'p2-ssr', 'p3-sr']);
  assert.deepEqual(activeTeam(s), ['p1-sr', 'p2-ssr', 'p3-sr']);   // 未設定なら保存されている最初の枠
  s = setActive(s, 2);
  assert.deepEqual(activeTeam(s), ['p1-sr', 'p2-ssr', 'p3-sr']);
  assert.equal(setActive(s, 5), s);
  // 手持ちから外れたら無効
  const { 'p3-sr': _, ...rest } = s.roster;
  assert.equal(activeTeam({ ...s, roster: rest }), null);
  assert.equal(activeTeam({ ...s, activeTeam: 'x' }), null);
});

test('fightersOf: 育成後のステータスを使う', () => {
  let s = setTeam(all, 0, ['p1-sr', 'p2-ssr', 'p3-sr']);
  s = feedCandy({ ...s, candy: 2 }, 'p1-sr', 2);
  const f = fightersOf(s, activeTeam(s));
  assert.deepEqual(f.map(x => x.charId), ['p1-sr', 'p2-ssr', 'p3-sr']);
  assert.deepEqual(f[0].stats, statsOf('p1-sr', s.roster['p1-sr']));
  assert.equal(f[0].stats.atk, 70);   // 振っていないので基本値
  assert.equal(f[0].level, levelOf(s.roster['p1-sr'].exp).level);
  assert.ok(f[0].level > 1);
  assert.equal(f[1].level, 1);
});

test('使う枠が未設定で枠1が空なら、保存されている最初の枠を使う', () => {
  const s = setTeam(all, 1, ['p1-sr', 'p2-ssr', 'p3-sr']);
  assert.deepEqual(activeTeam(s), ['p1-sr', 'p2-ssr', 'p3-sr']);
  // 明示的に選んだ空の枠はそのまま(勝手に変えない)
  assert.equal(activeTeam(setActive(s, 0)), null);
});

test('randomTeam: 遊べるキャラから3人、同じ友人は1人まで、仮キャラなし', async () => {
  const { randomTeam } = await import('../src/game/teams.js');
  const { CHARACTERS } = await import('../src/data/characters.js');
  const { makeRng } = await import('../src/battle/rng.js');
  const rng = makeRng(3);
  for (let i = 0; i < 300; i++) {
    const ids = randomTeam(rng);
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids.map(id => CHARACTERS[id].friend)).size, 3);
    assert.ok(ids.every(id => CHARACTERS[id] && !CHARACTERS[id].hidden));
  }
});

test('setTeam: ほかの枠に新しい版のキャラが入っていても消さない', () => {
  const s = { ...all, roster: { ...all.roster, 'future-ssr': newOwned() }, teams: [null, ['future-ssr', 'p1-sr', 'p2-sr'], ['p1-sr', 'p2-sr', 'p3-sr'], ['x', 'y', 'z']] };
  const t = setTeam(s, 0, ['p1-ssr', 'p2-ssr', 'p3-ssr']);
  assert.deepEqual(t.teams, [['p1-ssr', 'p2-ssr', 'p3-ssr'], ['future-ssr', 'p1-sr', 'p2-sr'], ['p1-sr', 'p2-sr', 'p3-sr'], ['x', 'y', 'z']]);
  assert.deepEqual(teamsOf(t), [['p1-ssr', 'p2-ssr', 'p3-ssr'], null, ['p1-sr', 'p2-sr', 'p3-sr']]);
  assert.deepEqual(setTeam({ ...all, teams: 'x' }, 2, ['p1-sr', 'p2-sr', 'p3-sr']).teams, [null, null, ['p1-sr', 'p2-sr', 'p3-sr']]);
});
