import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { COSMETICS, costumeImg } from '../src/data/cosmetics.js';
import { shopItems, equipCostume, grantCosmetic } from '../src/game/shop.js';
import { fightersOf } from '../src/game/teams.js';
import { knownFighter } from '../src/game/fighter-check.js';
import { defenseOf, validDefense } from '../src/game/friends.js';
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
  const list = costumes();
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

test('コスチューム: フレンドの防衛チームにも付き、読むときに確かめる', () => {
  const [id, c] = costumes()[0];
  const mates = ['nakata-sr', 'ogata-sr', 'yamaguchi-sr'].filter(x => CHARACTERS[x].friend !== CHARACTERS[c.charId].friend).slice(0, 2);
  const s = withTeam([c.charId, ...mates], s => equipCostume(grantCosmetic(s, id), c.charId, id));
  const d = defenseOf(s);
  assert.equal(d.fighters.find(f => f.charId === c.charId).costume, id);
  assert.ok(validDefense(d));
  assert.ok(!validDefense({ ...d, fighters: d.fighters.map(f => ({ ...f, costume: 'nope' })) }));
});

test('コスチューム: バトルの札の絵は、そのユニットのコスチューム(無ければ元の絵)', () => {
  const [id, c] = costumes()[0];
  assert.equal(portraitSrc({ charId: c.charId, side: 'B', costume: id }), c.img);
  assert.equal(portraitSrc({ charId: c.charId, side: 'B' }), `assets/chars/${c.charId}.jpg`);
  assert.equal(portraitSrc({ charId: c.charId, side: 'B', costume: 'nope' }), `assets/chars/${c.charId}.jpg`);
});
