import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS, FRIENDSHIPS } from '../src/data/characters.js';
import { validateData } from '../src/data/validate.js';

const clone = x => structuredClone(x);
const withChar = (id, change) => { const c = clone(CHARACTERS); change(c[id]); return c; };
const firstId = Object.keys(CHARACTERS)[0];

test('仮キャラのデータに問題がない', () => {
  assert.deepEqual(validateData(CHARACTERS, FRIENDSHIPS), []);
});

test('仮キャラ(テスト用・hidden)は3人 × SR/SSR の6体', () => {
  const list = Object.values(CHARACTERS).filter(c => c.hidden);
  assert.equal(list.length, 6);
  for (const f of ['p1', 'p2', 'p3']) {
    assert.deepEqual(list.filter(c => c.friend === f).map(c => c.rank).sort(), ['SR', 'SSR']);
  }
});

test('検出: 技が4つでない', () => {
  assert.ok(validateData(withChar(firstId, c => c.skills.pop()), FRIENDSHIPS).length > 0);
});

test('検出: skills[0] の mp が 0 でない', () => {
  assert.ok(validateData(withChar(firstId, c => { c.skills[0].mp = 5; }), FRIENDSHIPS).length > 0);
});

test('検出: 必殺技の mp が 0 でない', () => {
  assert.ok(validateData(withChar(firstId, c => { c.skills[3].mp = 5; }), FRIENDSHIPS).length > 0);
});

test('検出: 未知の特性 / kind / target、回復と追加効果の不正', () => {
  assert.ok(validateData(withChar(firstId, c => { c.trait = 'fly'; }), FRIENDSHIPS).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].kind = 'fly'; }), FRIENDSHIPS).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].target = 'everyone'; }), FRIENDSHIPS).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1] = { name: 'h', kind: 'heal', target: 'ally', ratio: 0, mp: 5 }; }), FRIENDSHIPS).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].also = [{ name: 'x', kind: 'fly', target: 'self', mp: 0 }]; }), FRIENDSHIPS).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].also = [{ name: 'x', kind: 'guard', target: 'self', mp: 0, also: [] }]; }), FRIENDSHIPS).length > 0);
  assert.deepEqual(validateData(withChar(firstId, c => { c.skills[1] = { name: 'h', kind: 'heal', target: 'ally', ratio: 0.3, cure: true, mp: 5, also: [{ name: 'g', kind: 'gauge', target: 'ally', amount: 10, mp: 0 }] }; }), FRIENDSHIPS), []);
});

test('検出: 友情技ペアが存在しない friend を指す', () => {
  const f = clone(FRIENDSHIPS); f[0].pair = ['p1', 'p9'];
  assert.ok(validateData(CHARACTERS, f).length > 0);
});

test('検出: id とキーが一致しない', () => {
  assert.ok(validateData(withChar(firstId, c => { c.id = 'zzz'; }), FRIENDSHIPS).length > 0);
});

test('仮キャラで全特性・全技種類・全体範囲が使われている', () => {
  const list = Object.values(CHARACTERS);
  for (const t of ['reviveOnce', 'poisonImmune', 'counterChance', 'tough', 'cleanse']) {
    assert.ok(list.some(c => c.trait === t), t);
  }
  const skills = list.flatMap(c => c.skills);
  for (const k of ['attack', 'buff', 'debuff', 'poison', 'guard', 'counter', 'gauge']) {
    assert.ok(skills.some(s => s.kind === k), k);
  }
  for (const t of ['enemyAll', 'allyAll']) assert.ok(skills.some(s => s.target === t), t);
});

test('SSR は同じ友人の SR より base の合計が高く、SR は支援技を持つ', () => {
  const list = Object.values(CHARACTERS);
  const sum = c => Object.values(c.base).reduce((a, b) => a + b, 0);
  for (const f of ['p1', 'p2', 'p3']) {
    const sr = list.find(c => c.friend === f && c.rank === 'SR');
    const ssr = list.find(c => c.friend === f && c.rank === 'SSR');
    assert.ok(sum(ssr) > sum(sr), f);
    assert.ok(sr.skills.some(s => s.kind === 'gauge' || s.kind === 'buff'), f);
  }
});

test('仮キャラの素早さは6体すべて異なる(行動順のテストが前提にしている)', () => {
  const spds = Object.values(CHARACTERS).filter(c => c.hidden).map(c => c.base.spd);
  assert.equal(new Set(spds).size, spds.length);
});

test('検出: face と flip の不正(省略や正しい値はエラーなし)', () => {
  const v = change => validateData(withChar(firstId, change), FRIENDSHIPS);
  assert.deepEqual(v(c => { c.face = { x: 40, y: 10 }; c.flip = true; }), []);
  assert.deepEqual(v(c => { c.face = { x: 120, y: 10 }; }), [`${firstId}: face が不正`]);
  assert.deepEqual(v(c => { c.face = { x: 'a' }; }), [`${firstId}: face が不正`]);
  assert.deepEqual(v(c => { c.flip = 'yes'; }), [`${firstId}: flip が不正`]);
});

import { faceOf, flipOf, facePosition } from '../src/ui/portrait.js';
test('faceOf / flipOf の既定値と指定値。遊べるキャラは全員顔の位置を持つ', async () => {
  assert.deepEqual(faceOf('nope'), { x: 55, y: 17 });
  assert.equal(flipOf('p1-sr'), false);
  assert.deepEqual(faceOf('nakata-ssr'), { x: 44, y: 17 });
  const { playableIds } = await import('../src/data/characters.js');
  for (const id of playableIds()) assert.notDeepEqual(faceOf(id), { x: 55, y: 17 }, id);
  // 顔の中心が枠の真ん中: x 50% の顔は 50%、端は 0〜100 に収まる
  const p = facePosition('nakata-ssr');
  assert.ok(p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100);
});

test('友人9人 × SR/SSR の18体が遊べるキャラ', async () => {
  const { playableIds } = await import('../src/data/characters.js');
  const ids = playableIds();
  const friends = ['nakata', 'ogata', 'yamaguchi', 'usukura', 'kinpara', 'naoto', 'sugai', 'kazuma', 'matsumura'];
  assert.equal(ids.length, 18);
  for (const f of friends) for (const r of ['sr', 'ssr']) {
    const c = CHARACTERS[`${f}-${r}`];
    assert.ok(c, `${f}-${r}`);
    assert.equal(c.friend, f);
    assert.equal(c.rank, r.toUpperCase());
    assert.ok(!c.hidden);
  }
  assert.ok(ids.every(id => !id.startsWith('p')));
});

test('友情技: 10組以上、ペアは実在する友人どうし(仮キャラ以外)', () => {
  const real = FRIENDSHIPS.filter(f => !f.pair.some(p => p.startsWith('p')));
  assert.ok(real.length >= 10, String(real.length));
  const friends = new Set(Object.values(CHARACTERS).filter(c => !c.hidden).map(c => c.friend));
  for (const f of real) for (const p of f.pair) assert.ok(friends.has(p), p);
  const keys = real.map(f => [...f.pair].sort().join());
  assert.equal(new Set(keys).size, keys.length);
});

test('SSR は同じ友人の SR よりステータスの合計が高い', () => {
  for (const c of Object.values(CHARACTERS).filter(x => !x.hidden && x.rank === 'SSR')) {
    const sr = CHARACTERS[`${c.friend}-sr`];
    const sum = b => b.hp / 5 + b.mp + b.atk + b.def + b.spd + b.foc;
    assert.ok(sum(c.base) > sum(sr.base), c.id);
  }
});
