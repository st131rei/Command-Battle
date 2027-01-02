import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS, voiceOf } from '../src/data/characters.js';
import { GIFTS } from '../src/data/gifts.js';
import { claimGifts, pendingGifts, nextCelebration, markGiftSeen } from '../src/game/gifts.js';
import { newSave, newOwned, normalize } from '../src/game/save.js';
import { decide } from '../src/game/sync.js';

const gift = GIFTS.find(g => g.id === 'bd-naoto-2026');
test('おがたのお届け物は12/24 0時から表示し、一度だけ受け取れる', () => {
  const start = Date.parse('2026-12-24T00:00:00+09:00');
  const before = markGiftSeen(newSave(), gift.id);
  const id = 'post-ogata-2026';
  assert.equal(pendingGifts(before, start - 1).some(g => g.id === id), false);
  assert.equal(nextCelebration(before, start - 1), undefined);
  assert.deepEqual(claimGifts(before, [id], start - 1), { save: before, received: [] });
  assert.equal(nextCelebration(before, start).id, id);
  const { save } = claimGifts(before, [id], start);
  assert.deepEqual(save.roster['ogata-ssr-post'], newOwned());
  assert.deepEqual(claimGifts(save, [id], start + 1), { save, received: [] });
});

const claim = save => claimGifts(save, [gift.id]);
const id = 'naoto-ssr-bd';

test('誕生日プレゼントは新規セーブに一度だけ届く', () => {
  assert.equal(gift.char, id);
  assert.equal(CHARACTERS[id].limited, 'bd');
  assert.equal(voiceOf({ charId: id }), 'naoto');
  const before = newSave();
  const { save, received } = claim(before);
  assert.deepEqual(before, newSave());
  assert.equal(received[0].gift, gift);
  assert.equal(pendingGifts(before).length, pendingGifts(save).length + 1);
  assert.deepEqual(save.roster[id], newOwned());
  assert.deepEqual(save.awakenStones, {});
  assert.deepEqual(claim(save), { save, received: [] });
});

test('所持済みなら育成を保ち、覚醒石を1個だけ加える', () => {
  const own = { ...newOwned(), exp: 50 };
  const before = { ...newSave(), roster: { [id]: own }, awakenStones: { [id]: 2 } };
  const { save } = claim(before);
  assert.equal(before.awakenStones[id], 2);
  assert.deepEqual(save.roster[id], own);
  assert.equal(claim(normalize(save)).save.awakenStones[id], 3);
});

test('受取印は文字列だけを重複なく残し、未知の印を保持する', () => {
  assert.deepEqual(normalize({ gifts: 'bad' }).gifts, []);
  const old = normalize({ gifts: ['future', 0, null, 'future', {}] });
  assert.deepEqual(old.gifts, ['future']);
  assert.ok(claim(old).save.gifts.includes('future'));
});

test('クラウドの自動採用と選択で受取印と演出の印を保ち、再配布しない', () => {
  const seen = markGiftSeen(newSave(), gift.id);
  assert.equal(nextCelebration(newSave(), Date.UTC(2026, 11, 20)), gift);   // かずまの誕生日プレゼント(1/2〜)より前
  assert.equal(nextCelebration(normalize(seen), Date.UTC(2026, 11, 20)), undefined);
  assert.equal(markGiftSeen(seen, gift.id), seen);
  assert.ok(pendingGifts(seen).includes(gift));
  assert.deepEqual(normalize({ giftsSeen: ['future', 0, 'future'] }).giftsSeen, ['future']);
  const { save } = claim(seen);
  const cloud = { data: JSON.stringify(save) };
  for (const action of ['adopt', 'choose']) {
    const d = decide({ local: action === 'adopt' ? newSave() : save, cloud, uid: 'user' });
    assert.equal(d.action, action);
    const adopted = d.cloud ?? d.save;
    assert.deepEqual(adopted.giftsSeen, save.giftsSeen);
    assert.deepEqual(claim(adopted).received, []);
    assert.equal(adopted.awakenStones[id], undefined);
  }
});

test('まつむら〈ドッグトレーナー〉を全員に配る(12/25 から、一度だけ)', () => {
  const start = Date.parse('2026-12-25T00:00:00+09:00');
  const id = 'dog-matsumura-2026';
  const s0 = newSave();
  assert.equal(pendingGifts(s0, start - 1).some(g => g.id === id), false);
  assert.ok(pendingGifts(s0, start).some(g => g.id === id));
  const { save } = claimGifts(s0, [id], start);
  assert.deepEqual(save.roster['matsumura-ssr-dog'], newOwned());
  assert.deepEqual(claimGifts(save, [id], start + 1).received, []);
});

test('同じ id の品物のプレゼントが2つあっても、1回分だけ受け取れる', () => {
  const g = { id: 'rank-dog1', title: 'x', items: { stones: 500 } };
  const raw = { ...newSave(), stones: 1000, boxGifts: [g, { ...g, items: { stones: 900 } }] };
  const sv = normalize(raw);
  assert.equal(sv.boxGifts.length, 1);
  assert.equal(sv.boxGifts[0].items.stones, 500);   // 先にあるほうを残す
  const now = Date.parse('2026-12-27T00:00:00+09:00');
  const r = claimGifts(sv, ['rank-dog1'], now);
  assert.equal(r.save.stones, 1500);
  assert.equal(r.received.length, 1);
  // normalize を通らないセーブでも二重に渡さない
  const r2 = claimGifts(raw, ['rank-dog1'], now);
  assert.equal(r2.save.stones, 1500);
  assert.equal(r2.received.length, 1);
  assert.deepEqual(r2.save.gifts, ['rank-dog1']);
});
