import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextIntro, markIntroSeen } from '../src/data/intros.js';
import { SPECIAL_BANNERS } from '../src/data/banners.js';
import { normalize } from '../src/game/save.js';

const { start, end } = SPECIAL_BANNERS.find(b => b.id === 'pu-yamaguchi');
test('やまぐちの登場は開催中の未視聴セーブで一度だけ', () => {
  const intro = nextIntro({}, start);
  assert.equal(intro.char, 'yamaguchi-ssr-bb');
  assert.equal(nextIntro({}, end - 1), intro);
  assert.equal(nextIntro(normalize(markIntroSeen(normalize({}), intro.id)), start), undefined);
});
test('開催前と終了時刻以降は登場しない', () => {
  assert.equal(nextIntro({}, start - 1), undefined);
  assert.equal(nextIntro({}, end), undefined);
});
