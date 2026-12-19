import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL } from './golden/compute.js';

// 特性テスト: 今の出力をそのまま固定する(tests/golden/compute.js を参照)。
// 落ちたら挙動が変わっている。期待値の作り直し(scripts/golden-update.mjs)は挙動を変えると決めたときだけ
const golden = name => JSON.parse(readFileSync(`tests/golden/${name}.json`, 'utf8'));
const plain = v => JSON.parse(JSON.stringify(v));

// 戦闘の結果(logic)と演出の手順(beats)を分けて確かめる(2026-12-19)。演出だけ変えたときは beats だけが変わるはず
test('ゴールデン: 300 試合の戦闘の結果(コマンド・events・state・ログ)が今と同じ', () => {
  const want = golden('battles');
  const got = ALL.battles(want.length);
  for (let i = 0; i < want.length; i++) {
    const { beats: _g, ...g } = got[i], { beats: _w, ...w } = want[i];
    assert.deepEqual(g, w, `seed ${want[i].seed}`);
  }
});
test('ゴールデン: 300 試合の演出の手順(beat)が今と同じ', () => {
  const want = golden('battles');
  const got = ALL.battles(want.length);
  for (let i = 0; i < want.length; i++) assert.equal(got[i].beats, want[i].beats, `seed ${want[i].seed}`);
});
for (const name of ['stats', 'texts', 'gacha', 'saves']) {
  test(`ゴールデン: ${name} が今と同じ`, () => {
    const want = golden(name), got = plain(ALL[name]());
    for (const k of Object.keys(want)) assert.deepEqual(got[k], want[k], k);
    assert.deepEqual(Object.keys(got), Object.keys(want));
  });
}
