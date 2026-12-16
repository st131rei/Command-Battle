import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL } from './golden/compute.js';

// 特性テスト: 今の出力をそのまま固定する(tests/golden/compute.js を参照)。
// 落ちたら挙動が変わっている。期待値の作り直し(scripts/golden-update.mjs)は挙動を変えると決めたときだけ
const golden = name => JSON.parse(readFileSync(`tests/golden/${name}.json`, 'utf8'));
const plain = v => JSON.parse(JSON.stringify(v));

test('ゴールデン: 300 試合の events・state・演出・ログが今と同じ', () => {
  const want = golden('battles');
  const got = ALL.battles(want.length);
  for (let i = 0; i < want.length; i++) assert.deepEqual(got[i], want[i], `seed ${want[i].seed}`);
});
for (const name of ['stats', 'texts', 'gacha', 'saves']) {
  test(`ゴールデン: ${name} が今と同じ`, () => {
    const want = golden(name), got = plain(ALL[name]());
    for (const k of Object.keys(want)) assert.deepEqual(got[k], want[k], k);
    assert.deepEqual(Object.keys(got), Object.keys(want));
  });
}
