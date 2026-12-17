import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulebook } from '../src/ui/rulebook.js';
import { BALANCE } from '../src/data/balance.js';

test('ルールブック: 章がそろい、数値は設定値から出る', () => {
  const r = rulebook();
  assert.deepEqual(r.map(x => x.id), ['flow', 'stats', 'damage', 'status', 'traits', 'grow', 'modes', 'online', 'event', 'shop', 'controls']);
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
