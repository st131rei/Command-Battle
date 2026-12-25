import { existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COSMETICS, COSMETIC_KINDS } from '../src/data/cosmetics.js';
import { cosmeticsOf, normalizeCosmetics, shopItems, buyCosmetic, equipCosmetic, equipped, cosmeticStyle, grantCosmetic, titleText } from '../src/game/shop.js';
import { newSave, normalize, newOwned } from '../src/game/save.js';
import { powerOf } from '../src/game/power.js';

const EMPTY = { owned: [], equip: { title: '', bg: '', mat: '' } };
const first = kind => shopItems(kind)[0];
const withCandy = n => ({ ...newSave(), candy: n });

test('ショップ: 種類と品目の数(称号15・背景4・プレイマット4)。値段は 200〜2000 の整数', () => {
  assert.deepEqual(COSMETIC_KINDS, ['title', 'bg', 'mat', 'voice', 'costume']);
  assert.equal(shopItems('title').length, 15);
  assert.equal(shopItems('bg').length, 4);
  assert.equal(shopItems('mat').length, 4);
  for (const [id, c] of Object.entries(COSMETICS)) {
    assert.ok(COSMETIC_KINDS.includes(c.kind), id);
    if (c.source !== 'event') assert.ok(Number.isInteger(c.price) && c.price >= 200 && c.price <= 2000, id);   // イベントの品は飴で売らない
    assert.ok(c.name, id);
    if (c.kind === 'title') assert.ok(c.text && c.text.length <= 12, id);
    if (c.kind === 'bg' || c.kind === 'mat') assert.match(c.css, /gradient/, id);
  }
});

test('ショップ: 何も無いセーブ・古いセーブは空の持ち物', () => {
  assert.deepEqual(cosmeticsOf(newSave()), EMPTY);
  assert.deepEqual(normalizeCosmetics(undefined), EMPTY);
  assert.deepEqual(normalizeCosmetics({ owned: 'x', equip: { bg: 'nope' } }), EMPTY);
  assert.deepEqual(normalizeCosmetics([1, 2]), EMPTY);
  assert.deepEqual(cosmeticsOf(normalize({ ...newSave(), cosmetics: { owned: 5, equip: 'a' } })), EMPTY);
});

test('ショップ: 飴がちょうど値段なら買えて 0 に、1足りなければ同じセーブ', () => {
  const id = first('bg'), price = COSMETICS[id].price;
  const s = buyCosmetic(withCandy(price), id);
  assert.equal(s.candy, 0);
  assert.deepEqual(cosmeticsOf(s).owned, [id]);
  const poor = withCandy(price - 1);
  assert.equal(buyCosmetic(poor, id), poor);
});

test('ショップ: 同じ品目は2回買えない・知らない id・準備中・イベント限定は買えない', () => {
  const id = first('title');
  const once = buyCosmetic(withCandy(10000), id);
  assert.equal(buyCosmetic(once, id), once);
  const rich = withCandy(10000);
  assert.equal(buyCosmetic(rich, 'nope'), rich);
  assert.equal(buyCosmetic(rich, '__proto__'), rich);
  for (const [cid, c] of Object.entries(COSMETICS)) {
    if (c.ready === false || c.source === 'event') assert.equal(buyCosmetic(rich, cid), rich, cid);
  }
});

test('ショップ: 持っている品目だけ使える。空で外せる。種類違いは使えない', () => {
  const bg = first('bg'), title = first('title');
  const none = withCandy(10000);
  assert.equal(equipCosmetic(none, 'bg', bg), none);   // 持っていない
  let s = buyCosmetic(buyCosmetic(none, bg), title);
  s = equipCosmetic(s, 'bg', bg);
  assert.equal(equipped(s, 'bg'), bg);
  assert.equal(equipCosmetic(s, 'bg', title), s);      // 種類違い
  assert.equal(equipCosmetic(s, 'nope', bg), s);       // 知らない種類
  s = equipCosmetic(s, 'bg', '');
  assert.equal(equipped(s, 'bg'), '');
});

test('ショップ: 知らない品目は持ち物から消さないが、使っている印は今の版が知るものだけ', () => {
  const bg = first('bg');
  const c = normalizeCosmetics({ owned: [bg, 'future-item', bg, 3], equip: { bg: 'future-item', title: bg, mat: '' } });
  assert.deepEqual(c.owned, [bg, 'future-item']);
  assert.deepEqual(c.equip, { title: '', bg: '', mat: '' });
  const d = normalizeCosmetics({ owned: [bg], equip: { bg } });
  assert.equal(d.equip.bg, bg);
});

test('ショップ: 使っている背景・プレイマットの CSS。外せば空', () => {
  const bg = first('bg'), mat = first('mat');
  let s = buyCosmetic(buyCosmetic(withCandy(10000), bg), mat);
  assert.equal(cosmeticStyle(s, 'bg'), '');
  s = equipCosmetic(equipCosmetic(s, 'bg', bg), 'mat', mat);
  assert.equal(cosmeticStyle(s, 'bg'), COSMETICS[bg].css);
  assert.equal(cosmeticStyle(s, 'mat'), COSMETICS[mat].css);
  assert.equal(cosmeticStyle(equipCosmetic(s, 'bg', ''), 'bg'), '');
});

test('ショップ: 見た目を買って使っても戦闘力は変わらない', () => {
  const own = newOwned();
  let s = { ...withCandy(10000), roster: { 'sugai-ssr': own } };
  const before = powerOf('sugai-ssr', s.roster['sugai-ssr']);
  for (const k of ['title', 'bg', 'mat']) { s = buyCosmetic(s, first(k)); s = equipCosmetic(s, k, first(k)); }
  assert.equal(powerOf('sugai-ssr', s.roster['sugai-ssr']), before);
  assert.deepEqual(s.roster, { 'sugai-ssr': own });
});

test('ショップ: normalize で持ち物が残る(書き出し・読み込みで戻る)', () => {
  const bg = first('bg');
  const s = equipCosmetic(buyCosmetic(withCandy(1000), bg), 'bg', bg);
  assert.deepEqual(cosmeticsOf(normalize(JSON.parse(JSON.stringify(s)))), cosmeticsOf(s));
});

test('値段(2026-12-16 見直し): 称号は元の4倍・背景は 500〜・プレイマットは 1000〜', () => {
  assert.deepEqual(Object.fromEntries(['t-rookie', 't-candy', 't-veteran', 't-sudden'].map(id => [id, COSMETICS[id].price])), { 't-rookie': 200, 't-candy': 320, 't-veteran': 400, 't-sudden': 600 });
  for (const id of shopItems('bg')) assert.ok(COSMETICS[id].price >= 500, id);
  for (const id of shopItems('mat')) assert.ok(COSMETICS[id].price >= 1000, id);
});

// ---- ボイス・コスチューム(2026-12-16。素材待ちで ready: false) ----
import { COSMETICS as C2 } from '../src/data/cosmetics.js';
import { hasVoice, equipCostume, costumeOf, COSTUME_KIND } from '../src/game/shop.js';
import { homeLinesOf, HOME_LINES, HOME_LINES_EXTRA } from '../src/game/home.js';

test('ボイス: 友人ごとに1品(声がそろったので売り場に出す)。持っていればセリフが10本になる', () => {
  const voices = Object.entries(C2).filter(([, c]) => c.kind === 'voice');
  assert.equal(voices.length, 9);
  for (const [id, c] of voices) { assert.equal(id, `v-${c.friend}`); assert.notEqual(c.ready, false); }
  assert.equal(shopItems('voice').length, 9);
  // 売るボイスの声(home6〜10)と、ホームの声(home1〜5)がそろっている
  for (const [, c] of voices) for (let i = 1; i <= 10; i++) assert.ok(existsSync(`assets/voice/${c.friend}/home${i}.mp3`), `${c.friend} home${i}`);
  const s = { ...newSave(), cosmetics: { owned: ['v-sugai'], equip: {} } };
  assert.ok(hasVoice(s, 'sugai'));
  assert.ok(!hasVoice(s, 'nakata'));
  assert.equal(homeLinesOf('sugai', hasVoice(s, 'sugai')).length, 10);
  assert.equal(homeLinesOf('nakata', hasVoice(s, 'nakata')).length, 5);
  for (const f of Object.keys(HOME_LINES)) assert.equal(HOME_LINES_EXTRA[f].length, 5, f);
});

test('ボイス: 追加セリフは docs/voice/home-lines-extra.md の表と同じ文字', async () => {
  const { readFileSync } = await import('node:fs');
  const md = readFileSync(new URL('../docs/voice/home-lines-extra.md', import.meta.url), 'utf8');
  for (const [f, lines] of Object.entries(HOME_LINES_EXTRA)) lines.forEach((t, i) => assert.ok(md.includes(`| home${i + 6}.mp3 | ${t} |`), `${f} ${t}`));
});

test('コスチューム: 持っているものをそのキャラにだけ使える。外せる。絵の場所を返す', () => {
  const id = 'cos-test';
  const saveWith = { ...newSave(), cosmetics: { owned: [id], equip: {} } };
  COSMETICS[id] = { kind: COSTUME_KIND, name: 'テスト', price: 800, ready: false, charId: 'sugai-ssr', img: 'assets/chars/cos-test.jpg' };
  try {
    let s = equipCostume(saveWith, 'sugai-ssr', id);
    assert.equal(costumeOf(s, 'sugai-ssr'), 'assets/chars/cos-test.jpg');
    assert.equal(costumeOf(s, 'sugai-sr'), '');
    assert.equal(equipCostume(saveWith, 'sugai-sr', id), saveWith);       // ほかのキャラには使えない
    assert.equal(equipCostume(newSave(), 'sugai-ssr', id).cosmetics, undefined);   // 持っていない
    s = equipCostume(s, 'sugai-ssr', '');
    assert.equal(costumeOf(s, 'sugai-ssr'), '');
    // normalize で残る
    const t = equipCostume(saveWith, 'sugai-ssr', id);
    assert.equal(costumeOf(normalize(JSON.parse(JSON.stringify(t))), 'sugai-ssr'), 'assets/chars/cos-test.jpg');
  } finally { delete COSMETICS[id]; }
});

test('レビュー: イベントで手に入れた見た目は、持っていればショップのその種類のタブに並んで使える', async () => {
  const { shelfItems } = await import('../src/game/shop.js');
  assert.ok(!shelfItems(newSave(), 'title').includes('t-w1-breaker'));   // 持っていなければ出ない(売り物ではない)
  const s = grantCosmetic(newSave(), 't-w1-breaker');
  assert.ok(shelfItems(s, 'title').includes('t-w1-breaker'));
  assert.deepEqual(shelfItems(s, 'title').slice(0, shopItems('title').length), shopItems('title'));
  assert.equal(titleText(equipCosmetic(s, 'title', 't-w1-breaker')), COSMETICS['t-w1-breaker'].text);
});

// キャラの詳細で着せ替え(2026-12-26): そのカードのコスチュームを持っていれば「元の絵」と並べる
import { costumeChoices } from '../src/game/shop.js';
test('着せ替えの選択肢: 持っていなければ空、持っていれば元の絵と並べ、使っているものに印', () => {
  let s = newSave();
  assert.deepEqual(costumeChoices(s, 'sugai-ssr'), []);
  s = { ...s, cosmetics: { owned: ['c-sugai-ssr-suit', 'c-ogata-ssr-jockey'], equip: {} } };
  assert.deepEqual(costumeChoices(s, 'sugai-ssr'), [{ id: '', name: '元の絵', on: true }, { id: 'c-sugai-ssr-suit', name: '勝負スーツ', on: false }]);
  s = equipCostume(s, 'sugai-ssr', 'c-sugai-ssr-suit');
  assert.deepEqual(costumeChoices(s, 'sugai-ssr').map(c => c.on), [false, true]);
  assert.deepEqual(costumeChoices(s, 'naoto-ssr'), []);
});
