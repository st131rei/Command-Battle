import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextIntro, markIntroSeen } from '../src/data/intros.js';
import { SPECIAL_BANNERS } from '../src/data/banners.js';
import { playIntro } from '../src/ui/fx/intro.js';
import { installDom } from './fake-dom.js';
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

for (const [button, target] of [['.ci-close', undefined], ['.ci-gacha', 'pu-yamaguchi']]) {
  test('登場を最後まで流して' + (target ? '限定ガチャを指定する' : 'ホームに戻る'), async t => {
    const doc = installDom(t);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const voices = [];
    const audio = {
      duckBgm() {}, playSe() {}, stopVoice() {},
      playVoice(folder, cue) { voices.push([folder, cue]); },
    };
    const result = playIntro(nextIntro({}, start), audio, new AbortController().signal);
    const root = doc.querySelector('.char-intro');
    root.click();
    t.mock.timers.tick(3500);
    assert.deepEqual(voices, [['yamaguchi-bb', 'intro-quote']]);
    assert.equal(root.querySelector('button'), null);
    t.mock.timers.tick(6200);
    assert.deepEqual(voices[1], ['yamaguchi-bb', 'intro-call']);
    assert.equal(root.querySelector('button'), null);
    t.mock.timers.tick(10000);
    assert.ok(doc.querySelector('.ci-card'));
    assert.ok(doc.querySelector('.ci-plate'));
    assert.equal(voices.length, 2);
    assert.equal(root.querySelector('.ci-gacha').textContent, '期間限定1/3 までやまぐちピックアップガチャ限定ガチャを回す');
    root.querySelector(button).click();
    assert.equal(await result, target);
    assert.equal(doc.querySelector('.char-intro'), null);
  });
}
