import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { COSMETICS, costumeImg } from '../src/data/cosmetics.js';
import { shopItems, equipCostume, grantCosmetic } from '../src/game/shop.js';
import { fightersOf } from '../src/game/teams.js';
import { knownFighter } from '../src/game/fighter-check.js';
import { createBattle, getUnit } from '../src/battle/state.js';
import { newSave, newOwned } from '../src/game/save.js';
import { CHARACTERS } from '../src/data/characters.js';
import { portraitSrc } from '../src/ui/portrait.js';

// コスチューム(2026-12-16): 決まったキャラ(恒常すがい SSR なら恒常すがい SSR)だけ・飴 2000〜・オンラインで相手にも見える
const costumes = () => Object.entries(COSMETICS).filter(([, c]) => c.kind === 'costume');
const withTeam = (ids, extra = s => s) => {
  let s = newSave();
  for (const id of ids) s = { ...s, roster: { ...s.roster, [id]: newOwned() } };
  return extra({ ...s, teams: [ids], activeTeam: 0 });
};

test('コスチューム: 人気の SSR 数枚。決まった1枚のカード用・飴 2000 以上・絵があって売り場に出ている', () => {
  const list = costumes().filter(([, c]) => c.source !== 'event');
  assert.ok(list.length >= 3 && list.length <= 5);
  for (const [id, c] of list) {
    assert.match(c.charId, /-ssr$/, id);
    assert.ok(c.price >= 2000, id);
    assert.equal(c.img, `assets/chars/${id}.jpg`, id);
    assert.notEqual(c.ready, false, id);
    assert.ok(existsSync(new URL(`../${c.img}`, import.meta.url)), c.img);
  }
  assert.equal(shopItems('costume').length, list.length);
});

test('コスチューム: costumeImg は、そのカード用のときだけ絵の場所を返す', () => {
  const [id, c] = costumes()[0];
  assert.equal(costumeImg(id, c.charId), c.img);
  assert.equal(costumeImg(id, c.charId.replace('-ssr', '-sr')), '');   // 同じ友人の SR には使えない
  assert.equal(costumeImg('t-rookie', c.charId), '');
  assert.equal(costumeImg('nope', c.charId), '');
  assert.equal(costumeImg(undefined, c.charId), '');
});

test('コスチューム: 編成の Fighter に付き、バトルのユニットに残る(相手の札にも出せる)', () => {
  const [id, c] = costumes()[0];
  const s = withTeam([c.charId], s => equipCostume(grantCosmetic(s, id), c.charId, id));
  const [f] = fightersOf(s, [c.charId]);
  assert.equal(f.costume, id);
  assert.ok(knownFighter(f));
  const b = createBattle([f], [f]);
  assert.equal(getUnit(b, 'A0').costume, id);
  assert.equal(getUnit(b, 'B0').costume, id);
  // 使っていなければ付かない(今までの形のまま)
  const [g] = fightersOf(withTeam([c.charId]), [c.charId]);
  assert.ok(!('costume' in g));
  assert.ok(!('costume' in getUnit(createBattle([g], [g]), 'A0')));
});

test('コスチューム: ほかのカードのコスチュームや知らない id は、通信で来てもはじく', () => {
  const [id, c] = costumes()[0];
  const [f] = fightersOf(withTeam([c.charId]), [c.charId]);
  assert.ok(!knownFighter({ ...f, costume: 'nope' }));
  assert.ok(!knownFighter({ ...f, costume: 7 }));
  const other = costumes().find(([, x]) => x.charId !== c.charId);
  if (other) assert.ok(!knownFighter({ ...f, costume: other[0] }));
  // バトルは念のため、おかしなコスチュームを付けない
  assert.ok(!('costume' in getUnit(createBattle([{ ...f, costume: 'nope' }], [f]), 'A0')));
});

test('コスチューム: バトルの札の絵は、そのユニットのコスチューム(無ければ元の絵)', () => {
  const [id, c] = costumes()[0];
  assert.equal(portraitSrc({ charId: c.charId, side: 'B', costume: id }), c.img);
  assert.equal(portraitSrc({ charId: c.charId, side: 'B' }), `assets/chars/${c.charId}.jpg`);
  assert.equal(portraitSrc({ charId: c.charId, side: 'B', costume: 'nope' }), `assets/chars/${c.charId}.jpg`);
});

test('イベントのコスチューム: まつむら〈ドッグトレーナー〉の3着は交換所だけ。普通の絵と逆鱗の絵がある', () => {
  const ev = costumes().filter(([, c]) => c.source === 'event');
  assert.equal(ev.length, 3);
  for (const [id, c] of ev) {
    assert.equal(c.charId, 'matsumura-ssr-dog');
    for (const img of [c.img, c.rage]) assert.ok(existsSync(new URL(`../${img}`, import.meta.url)), img);
    assert.equal(portraitSrc({ charId: c.charId, side: 'A', costume: id }), c.img);
    assert.equal(portraitSrc({ charId: c.charId, side: 'A', costume: id, rage: true }), c.rage);
  }
  assert.equal(portraitSrc({ charId: 'matsumura-ssr-dog', side: 'A', rage: true }), 'assets/chars/matsumura-ssr-dog-rage.jpg');
  assert.equal(shopItems('costume').some(id => COSMETICS[id].source === 'event'), false);
});
