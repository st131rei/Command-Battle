import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { specLines } from '../src/ui/spec-lines.js';

test('全キャラの技の仕様と郵便屋さんの補足', () => {
  for (const c of Object.values(CHARACTERS)) {
    assert.deepEqual(specLines(c.id).slice(0, 4).map(s => s.h), c.skills.map(s => s.name));
  }
  const guard = specLines('nakata-ssr').find(s => s.h === 'かばう').p.join('');
  assert.match(guard, /誰よりも先に動く/);
  assert.match(guard, /1\.3 倍/);
  assert.match(specLines('sugai-ssr-w1')[1].p.join(''), /威力 180.*MP 15/);
  assert.equal(specLines('ogata-ssr-post')[4].h, '荷物が届くタイミング');
});
