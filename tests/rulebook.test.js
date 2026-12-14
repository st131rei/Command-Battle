import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulebook } from '../src/ui/rulebook.js';
import { BALANCE } from '../src/data/balance.js';

test('ルールブック: 章がそろい、数値は設定値から出る', () => {
  const r = rulebook();
  assert.deepEqual(r.map(x => x.id), ['flow', 'stats', 'damage', 'status', 'traits', 'grow', 'modes']);
  const text = JSON.stringify(r);
  for (const x of Object.values(BALANCE.dots)) assert.ok(text.includes(`${x.name}: 攻撃 × ${x.ratio}、${x.turns}ターン`));
  assert.ok(text.includes(`${BALANCE.suddenStart}ターン目から`));
  assert.ok(!/undefined|NaN/.test(text));
  for (const c of r) for (const b of c.blocks) assert.ok(b.h && b.p.length > 0);
});
