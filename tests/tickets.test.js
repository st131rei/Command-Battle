import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { newSave, newOwned, normalize } from '../src/game/save.js';
import { ssrChoices, useSsrTicket, addItems, itemsText } from '../src/game/tickets.js';
import { claimGifts, pendingGifts } from '../src/game/gifts.js';

test('ssrChoices: 恒常のSSR 9人。限定・hidden は入らない', () => {
  const ids = ssrChoices();
  assert.equal(ids.length, 9);
  for (const id of ids) { const c = CHARACTERS[id]; assert.ok(c.rank === 'SSR' && !c.hidden && !c.limited, id); }
});

test('useSsrTicket: 券が1枚減り、キャラが入る。持っていれば覚醒石。券が無い・選べないなら null', () => {
  const s0 = addItems(newSave(), { ssrTicket: 1 });
  assert.equal(s0.tickets.ssr, 1);
  const r = useSsrTicket(s0, 'nakata-ssr');
  assert.equal(r.stone, false);
  assert.equal(r.save.tickets.ssr, 0);
  assert.deepEqual(r.save.roster['nakata-ssr'], newOwned());
  const r2 = useSsrTicket(addItems(r.save, { ssrTicket: 1 }), 'nakata-ssr');
  assert.equal(r2.stone, true);
  assert.equal(r2.save.awakenStones['nakata-ssr'], 1);
  assert.equal(useSsrTicket(r.save, 'ogata-ssr'), null);
  assert.equal(useSsrTicket(s0, 'matsumura-ssr-dog'), null);
});

test('addItems: 星片・雫・2種のチケットを足す', () => {
  const s = addItems(newSave(), { stones: 500, drops: 3, someday: 1, ssrTicket: 1 });
  assert.equal(s.stones, newSave().stones + 500);
  assert.equal(s.drops, 3);
  assert.deepEqual(s.tickets, { someday: 1, ssr: 1 });
  assert.equal(itemsText({ stones: 500, drops: 3, someday: 1, ssrTicket: 1 }), '星片 500・深層の雫 3・いつかのチケット 1・SSR確定交換チケット 1');
  assert.equal(itemsText({ stones: 100, drops: 0, someday: 1, ssrTicket: 0 }), '星片 100・いつかのチケット 1');
});

test('チケットはセーブで整えられ、項目が無い古いセーブには作らない', () => {
  assert.equal('tickets' in normalize(newSave()), false);
  assert.deepEqual(normalize({ ...newSave(), tickets: { someday: -1, ssr: 2.5 } }).tickets, { someday: 0, ssr: 2 });   // 小数は切り捨て
  assert.deepEqual(normalize({ ...newSave(), tickets: { someday: 2, ssr: 1 } }).tickets, { someday: 2, ssr: 1 });
});

test('プレゼントBOX: セーブに積んだ品物のプレゼントを一度だけ受け取れる', () => {
  const box = [{ id: 'rank-dog1', title: 'ランキングの報酬(1位)', items: { stones: 500, drops: 3, someday: 1, ssrTicket: 1 } }];
  const s0 = { ...newSave(), boxGifts: box, gifts: ['bd-naoto-2026', 'post-ogata-2026'] };
  assert.ok(pendingGifts(s0, 0).some(g => g.id === 'rank-dog1'));
  const { save, received } = claimGifts(s0, ['rank-dog1'], 0);
  assert.equal(received.length, 1);
  assert.equal(save.stones, s0.stones + 500);
  assert.deepEqual(save.tickets, { someday: 1, ssr: 1 });
  assert.equal(pendingGifts(save, 0).some(g => g.id === 'rank-dog1'), false);
  assert.deepEqual(claimGifts(save, ['rank-dog1'], 0).received, []);
  assert.deepEqual(normalize(s0).boxGifts, box);
  assert.deepEqual(normalize({ ...s0, boxGifts: [{ id: 3 }, { id: 'x', title: 't', items: { stones: -1 } }] }).boxGifts, [{ id: 'x', title: 't', items: { stones: 0, drops: 0, someday: 0, ssrTicket: 0 } }]);
});
