import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { validateData } from '../src/data/validate.js';

const clone = x => structuredClone(x);
const withChar = (id, change) => { const c = clone(CHARACTERS); change(c[id]); return c; };
const firstId = Object.keys(CHARACTERS)[0];

test('仮キャラのデータに問題がない', () => {
  assert.deepEqual(validateData(CHARACTERS), []);
});

test('仮キャラ(テスト用・hidden)は3人 × SR/SSR の6体', () => {
  const list = Object.values(CHARACTERS).filter(c => c.hidden && !c.boss && !c.enemy);
  assert.equal(list.length, 6);
  for (const f of ['p1', 'p2', 'p3']) {
    assert.deepEqual(list.filter(c => c.friend === f).map(c => c.rank).sort(), ['SR', 'SSR']);
  }
});

test('検出: 技が4つでない', () => {
  assert.ok(validateData(withChar(firstId, c => c.skills.pop())).length > 0);
});

test('検出: skills[0] の mp が 0 でない', () => {
  assert.ok(validateData(withChar(firstId, c => { c.skills[0].mp = 5; })).length > 0);
});

test('検出: 必殺技の mp が 0 でない', () => {
  assert.ok(validateData(withChar(firstId, c => { c.skills[3].mp = 5; })).length > 0);
});

test('検出: 未知の特性 / kind / target、回復と追加効果の不正', () => {
  assert.ok(validateData(withChar(firstId, c => { c.trait = 'fly'; })).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].kind = 'fly'; })).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].target = 'everyone'; })).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1] = { name: 'h', kind: 'heal', target: 'ally', ratio: 0, mp: 5 }; })).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].also = [{ name: 'x', kind: 'fly', target: 'self', mp: 0 }]; })).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].also = [{ name: 'x', kind: 'guard', target: 'self', mp: 0, also: [] }]; })).length > 0);
  assert.deepEqual(validateData(withChar(firstId, c => { c.skills[1] = { name: 'h', kind: 'heal', target: 'ally', ratio: 0.3, cure: true, mp: 5, also: [{ name: 'g', kind: 'gauge', target: 'ally', amount: 10, mp: 0 }] }; })), []);
});

test('検出: 連携ボーナスの形が不正', () => {
  assert.ok(validateData(withChar(firstId, c => { c.skills[3].combo = { text: '', also: [] }; })).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[3].combo = { text: 'x', also: [{ name: 'x', kind: 'fly', target: 'self', mp: 0 }] }; })).length > 0);
  assert.ok(validateData(withChar(firstId, c => { c.skills[1].combo = { text: 'x', also: [{ name: 'g', kind: 'gauge', target: 'ally', amount: 10, mp: 0 }] }; })).length > 0);   // 必殺技だけ
});

test('検出: id とキーが一致しない', () => {
  assert.ok(validateData(withChar(firstId, c => { c.id = 'zzz'; })).length > 0);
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
  const spds = Object.values(CHARACTERS).filter(c => c.hidden && !c.boss && !c.enemy).map(c => c.base.spd);
  assert.equal(new Set(spds).size, spds.length);
});

test('検出: face と flip の不正(省略や正しい値はエラーなし)', () => {
  const v = change => validateData(withChar(firstId, change));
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

test('友人9人 × SR/SSR の18体が恒常の遊べるキャラ', async () => {
  const { regularIds } = await import('../src/data/characters.js');
  const ids = regularIds();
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

test('SSR は同じ友人の SR よりステータスの合計が高い', () => {
  for (const c of Object.values(CHARACTERS).filter(x => !x.hidden && x.rank === 'SSR')) {
    const sr = CHARACTERS[`${c.friend}-sr`];
    const sum = b => b.hp / 5 + b.mp + b.atk + b.def + b.spd + b.foc;
    assert.ok(sum(c.base) > sum(sr.base), c.id);
  }
});

test('限定キャラ(w1): 限定すがい SSR・限定きんぱら SR。友人・二つ名・イベントの印を持ち、恒常のキャラには入らない', async () => {
  const { playableIds, regularIds } = await import('../src/data/characters.js');
  const s = CHARACTERS['sugai-ssr-w1'], k = CHARACTERS['kinpara-sr-w1'];
  assert.deepEqual([s.friend, s.rank, s.variant, s.limited], ['sugai', 'SSR', '冬の選手権', 'w1']);
  assert.deepEqual([k.friend, k.rank, k.variant, k.limited], ['kinpara', 'SR', '応援団長', 'w1']);
  assert.ok(playableIds().includes('sugai-ssr-w1') && playableIds().includes('kinpara-sr-w1'));
  assert.ok(!regularIds().includes('sugai-ssr-w1') && !regularIds().includes('kinpara-sr-w1'));
  assert.equal(s.trait2, CHARACTERS['sugai-ssr'].trait2);
  assert.equal(k.trait2, CHARACTERS['kinpara-sr'].trait2);
});

test('強敵(boss-w1): 隠し・強敵の印・4つの技。遊べるキャラに入らない', async () => {
  const { playableIds } = await import('../src/data/characters.js');
  const b = CHARACTERS['boss-w1'];
  assert.ok(b.hidden && b.boss);
  assert.equal(b.skills.length, 4);
  assert.ok(!playableIds().includes('boss-w1'));
});

import { PICKUP_ORDER, SPECIAL_BANNERS } from '../src/data/banners.js';
import { EVENTS } from '../src/data/events.js';
import { pickupOrder } from '../src/game/gacha.js';
test('ピックアップの順番: 決まった表で、恒常の SSR が全員1回ずつ入っている(足すときは後ろに)', () => {
  // 2026-12-27 の順番(この順で3日ごとに回っている。並べ替えると今のピックアップが変わる)
  assert.deepEqual(PICKUP_ORDER.slice(0, 9), ['nakata-ssr', 'ogata-ssr', 'yamaguchi-ssr', 'usukura-ssr', 'kinpara-ssr', 'naoto-ssr', 'sugai-ssr', 'kazuma-ssr', 'matsumura-ssr']);
  const regular = Object.values(CHARACTERS).filter(c => c.rank === 'SSR' && !c.hidden && !c.limited).map(c => c.id);
  assert.deepEqual([...PICKUP_ORDER].sort(), [...regular].sort());
  assert.equal(new Set(PICKUP_ORDER).size, PICKUP_ORDER.length);
  assert.deepEqual(pickupOrder(), PICKUP_ORDER);
});

test('限定ガチャ・特別なガチャのピックアップは限定キャラ(恒常の一覧と重ならないように)', () => {
  for (const b of SPECIAL_BANNERS) assert.ok(CHARACTERS[b.pickup]?.limited, b.id);
  for (const ev of EVENTS) {
    if (!ev.limited) continue;
    assert.ok(CHARACTERS[ev.limited.ssr]?.limited && CHARACTERS[ev.limited.ssr].rank === 'SSR', ev.id);
    assert.ok(CHARACTERS[ev.limited.sr]?.limited && CHARACTERS[ev.limited.sr].rank === 'SR', ev.id);
  }
});
