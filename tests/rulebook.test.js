import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulebook } from '../src/ui/rulebook.js';
import { BALANCE } from '../src/data/balance.js';

test('ルールブック: 章がそろい、数値は設定値から出る', () => {
  const r = rulebook();
  assert.deepEqual(r.map(x => x.id), ['flow', 'stats', 'damage', 'status', 'traits', 'manager', 'grow', 'modes', 'online', 'tour', 'event', 'shop', 'controls']);
  const text = JSON.stringify(r);
  assert.ok(text.includes('称号: 15種類・飴 200〜600'));
  assert.ok(text.includes('背景: 4種類・飴 500〜800'));
  assert.ok(text.includes('プレイマット: 4種類・飴 1000〜1500'));
  for (const x of Object.values(BALANCE.dots)) assert.ok(text.includes(`${x.name}: 攻撃 × ${x.ratio}、${x.turns}ターン`));
  assert.ok(text.includes(`${BALANCE.suddenStart}ターン目から`));
  assert.ok(!/undefined|NaN|Infinity/.test(text));
  assert.ok(!text.includes('友情技'));
  assert.ok(!text.includes('バトルでも経験値が入る'));
  for (const c of r) for (const b of c.blocks) assert.ok(b.h && b.p.length > 0);
});

test('ルールブック: 通貨は「星片」。「石」だけの書き方が残っていない', () => {
  const all = rulebook().flatMap(c => c.blocks.flatMap(b => [b.h, ...b.p])).join('\n');
  assert.match(all, /星片/);
  assert.doesNotMatch(all.replaceAll('覚醒石', ''), /石/);
});

test('ルールブック: イベントの章は、今(か次)のイベントの決まりで書く。レイドならレイドの説明', async () => {
  const { rulebookEvent } = await import('../src/ui/rulebook.js');
  const { EVENTS, DAY } = await import('../src/data/events.js');
  const w1 = EVENTS.find(e => e.id === 'w1');
  const raid = { ...EVENTS.find(e => e.kind === 'raid'), start: w1.start + 20 * DAY };
  const list = [w1, raid];
  assert.equal(rulebookEvent(w1.start + DAY, list), w1);
  assert.equal(rulebookEvent(w1.start + 10 * DAY, list), raid, '次に開くもの');
  assert.equal(rulebookEvent(raid.start + DAY, list), raid);
  assert.equal(rulebookEvent(raid.start + 100 * DAY, list), raid, '最後に開いたもの');
  const chapter = now => JSON.stringify(rulebook(now).find(c => c.id === 'event'));
  // 本物の表で: 開催中のイベントの章
  const open = chapter(w1.start + DAY);
  assert.match(open, new RegExp(`与えたダメージ ${w1.medal.per} ごとにメダル 1`));
  assert.ok(!/undefined|NaN/.test(open));
});

test('ルールブック: レイドの章には、みんなで削ること・子分・みんなの報酬・ランキングが書いてある', async () => {
  const { EVENTS } = await import('../src/data/events.js');
  const raid = EVENTS.find(e => e.kind === 'raid');
  const saved = raid.start;
  const now = Date.parse('2030-01-01');
  raid.start = now - 1000;
  try {
    const text = JSON.stringify(rulebook(now).find(c => c.id === 'event'));
    for (const word of ['みんなで', '子分', 'みんなの報酬', 'ランキング', `×${raid.raid.exposedTake}`]) assert.ok(text.includes(word), word);
    assert.ok(!text.includes('限定ガチャ'));
    assert.ok(!text.includes('初めて倒した'));
    assert.ok(!/undefined|NaN/.test(text));
  } finally { raid.start = saved; }
});
