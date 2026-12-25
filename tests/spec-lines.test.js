import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { specLines } from '../src/ui/spec-lines.js';

test('仕様のタブ: 技は出さず、仕組み → 逆鱗 → 特性 → 細かい決まり', () => {
  for (const c of Object.values(CHARACTERS)) {
    const hs = specLines(c.id).map(s => s.h);
    for (const sk of c.skills) assert.ok(!hs.includes(sk.name) && !hs.includes('必殺 ' + sk.name), c.id + ' ' + sk.name);
  }
  assert.deepEqual(specLines('ogata-ssr-post').map(s => s.h),
    ['特性 再配達', '特性 アンカー', '荷物が届くタイミング', '受取拒否で返すもの', '年賀くじの確率']);
  assert.deepEqual(specLines('matsumura-ssr-dog').map(s => s.h), ['アレン', 'マーキングと追撃', '取ってこい!', '逆鱗モード',
    '怒りの掌底', 'リベンジ', '咆哮', '必殺 逆鱗', '特性 忠犬', '特性 怒髪天', '特性 アンカー', '追撃が起きない攻撃', 'ゴールデンタイムの攻撃']);
  assert.match(specLines('matsumura-ssr-dog')[5].p.join(''), /威力 200.*MP 15/);
});
