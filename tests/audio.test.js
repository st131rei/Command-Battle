import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, voiceWins, createAudio } from '../src/ui/audio.js';

const mem = (init = {}) => {
  const m = { ...init };
  return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } };
};

// 偽の Audio。play() の結果と呼び出しを記録する
function fakeAudio({ reject = false } = {}) {
  const made = [];
  const makeAudio = src => {
    const a = {
      src, volume: 1, loop: false, paused: true, listeners: {},
      play() { this.paused = false; return reject ? Promise.reject(new Error('404')) : Promise.resolve(); },
      pause() { this.paused = true; },
      addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
      fire(t) { for (const f of this.listeners[t] || []) f(); },
    };
    made.push(a);
    return a;
  };
  return { made, makeAudio };
}

function openingAudio(t, muted = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { made, makeAudio } = fakeAudio();
  const audio = createAudio({ settings: { ...DEFAULT_SETTINGS, muted }, makeAudio, setTimeout });
  audio.playBgm('bgm-opening');
  audio.playBgm('bgm-home', { fadeMs: 1000 });
  return { made, audio };
}

test('ホーム曲をすぐ鳴らし、前の曲は1秒かけて消す', t => {
  const { made: [old, home] } = openingAudio(t);
  assert.equal(old.paused, false);
  assert.equal(home.paused, false);
  const initial = old.volume;
  t.mock.timers.tick(500);
  assert.ok(old.volume > 0 && old.volume < initial);
  t.mock.timers.tick(500);
  assert.equal(old.paused, true);
  assert.equal(old.volume, 0);
});

test('切り替え中に対戦へ進んでも対戦曲だけが残る', t => {
  const { made, audio } = openingAudio(t);
  audio.playBgm('bgm-battle');
  t.mock.timers.tick(1000);
  assert.deepEqual(made.map(a => a.paused), [true, true, false]);
});

test('消音ならフェード指定でも曲を鳴らさない', t => {
  assert.equal(openingAudio(t, true).made.length, 0);
});

test('既定値', () => {
  assert.deepEqual(DEFAULT_SETTINGS, { bgm: 0.4, se: 0.6, voice: 0.8, muted: false, speed: 1 });
});

test('保存したものを読み戻せる', () => {
  const st = mem();
  saveSettings(st, { ...DEFAULT_SETTINGS, bgm: 0.1, speed: 2, muted: true });
  assert.deepEqual(loadSettings(st), { ...DEFAULT_SETTINGS, bgm: 0.1, speed: 2, muted: true });
});

test('壊れた JSON・getItem の例外・範囲外は既定値に戻る', () => {
  assert.deepEqual(loadSettings(mem({ 'cb-settings': '{' })), DEFAULT_SETTINGS);
  assert.deepEqual(loadSettings({ getItem() { throw new Error('denied'); } }), DEFAULT_SETTINGS);
  assert.deepEqual(loadSettings(null), DEFAULT_SETTINGS);
  const s = loadSettings(mem({ 'cb-settings': JSON.stringify({ bgm: 5, voice: -1, se: 'x', speed: 3, muted: 'yes' }) }));
  assert.deepEqual(s, { ...DEFAULT_SETTINGS, bgm: 1, voice: 0 });
});

test('読み込んだ設定を書き換えても既定値は変わらない', () => {
  const s = loadSettings(mem());
  s.bgm = 0;
  assert.equal(DEFAULT_SETTINGS.bgm, 0.4);
});

test('saveSettings は setItem の例外で落ちない', () => {
  assert.doesNotThrow(() => saveSettings({ setItem() { throw new Error('quota'); } }, DEFAULT_SETTINGS));
});

test('声の優先度: 必殺は被弾を上書き、被弾は必殺を上書きしない、同じ強さは上書き', () => {
  assert.equal(voiceWins('damage1', 'special'), true);
  assert.equal(voiceWins('special', 'damage1'), false);
  assert.equal(voiceWins('attack1', 'attack2'), true);
  assert.equal(voiceWins('faint', 'victory'), true);   // 決着の直前は必ず誰かが倒れているので、勝利が上書きする
  assert.equal(voiceWins('victory', 'special'), false);
  assert.equal(voiceWins('heal', 'select'), false);
  assert.equal(voiceWins(null, 'select'), true);
});

test('ファイルが無くても例外も未処理の拒否も出ない', async () => {
  const caught = [];
  const onRej = r => caught.push(r);
  process.on('unhandledRejection', onRej);
  try {
    const { makeAudio } = fakeAudio({ reject: true });
    const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
    a.unlock(); a.playSe('se-hit'); a.playVoice('p1', 'special'); a.playBgm('bgm-battle'); a.stopBgm();
    await new Promise(r => setTimeout(r, 20));
  } finally {
    process.off('unhandledRejection', onRej);
  }
  assert.deepEqual(caught, []);
});

test('パスと音量', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: { ...DEFAULT_SETTINGS, se: 0.5, voice: 0.7, bgm: 0.3 }, makeAudio });
  a.playSe('se-hit'); a.playVoice('nakata', 'special'); a.playBgm('bgm-home');
  assert.deepEqual(made.map(x => x.src), ['assets/sound/se-hit.mp3', 'assets/voice/nakata/special.mp3', 'assets/sound/bgm-home.mp3']);
  // 設定の音量 × 混ぜ具合(BGM ×0.5・声 ×1.25)。HTMLAudio は 1 まで
  assert.deepEqual(made.map(x => x.volume), [0.5, 0.875, 0.15]);
  assert.equal(made[2].loop, true);
});

test('muted なら makeAudio を呼ばず、BGM も止まる', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  a.playBgm('bgm-battle');
  a.setSettings({ ...DEFAULT_SETTINGS, muted: true });
  assert.equal(made[0].paused, true);
  a.playSe('se-hit'); a.playVoice('p1', 'special'); a.playBgm('bgm-home');
  assert.equal(made.length, 1);
  assert.equal(a.settings().muted, true);
});

test('声の再生中に優先度の低い声は捨てられ、高い声は前の声を止めてから鳴る', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  a.playVoice('p1', 'attack1');
  a.playVoice('p2', 'damage1');
  assert.equal(made.length, 1);
  a.playVoice('p2', 'special');
  assert.equal(made.length, 2);
  assert.equal(made[0].paused, true);
  made[1].fire('ended');
  a.playVoice('p2', 'select');
  assert.equal(made.length, 3);
});

test('同じ BGM をもう一度頼んでも作り直さない', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  a.playBgm('bgm-battle'); a.playBgm('bgm-battle');
  assert.equal(made.length, 1);
  a.playBgm('bgm-win', { loop: false });
  assert.equal(made[0].paused, true);
  assert.equal(made[1].loop, false);
  assert.equal(made[1].src, 'assets/sound/bgm-win.wav');   // 勝利・敗北のジングルは自前の wav
});

// Web Audio の偽物(iPhone 向けの経路)
function fakeCtx({ decodeFails = false } = {}) {
  const started = [];
  const ctx = {
    state: 'suspended', destination: {},
    resume() { this.state = 'running'; return Promise.resolve(); },
    decodeAudioData(buf) { return decodeFails ? Promise.reject(new Error('bad')) : Promise.resolve({ buf }); },
    createGain() { return { gain: { value: 1 }, connect() {} }; },
    createBufferSource() {
      const src = { buffer: null, loop: false, onended: null, stopped: false,
        connect(g) { this.gain = g; }, start() { started.push(this); }, stop() { this.stopped = true; } };
      return src;
    },
  };
  return { ctx, started };
}
const flush = () => new Promise(r => setTimeout(r, 0));

test('AudioContext があれば、最初のタップで resume し、効果音は読み込んだ音を鳴らす', async () => {
  const { ctx, started } = fakeCtx();
  const loads = [];
  const a = createAudio({ settings: DEFAULT_SETTINGS, ctx, load: async url => { loads.push(url); return new ArrayBuffer(8); } });
  a.unlock();
  assert.equal(ctx.state, 'running');
  a.playSe('se-hit');
  await flush(); await flush();
  assert.deepEqual(loads, ['assets/sound/se-hit.mp3']);
  assert.equal(started.length, 1);
  assert.equal(started[0].gain.gain.value, 0.6);
  a.playSe('se-hit');
  await flush(); await flush();
  assert.equal(loads.length, 1);   // 2回目は読み込み済みを使う
  assert.equal(started.length, 2);
});

test('AudioContext 経路: 読み込み・解読の失敗は黙って無視し、声の枠も空く', async () => {
  const caught = [];
  const onRej = r => caught.push(r);
  process.on('unhandledRejection', onRej);
  try {
    const { ctx, started } = fakeCtx({ decodeFails: true });
    const a = createAudio({ settings: DEFAULT_SETTINGS, ctx, load: async () => { throw new Error('404'); } });
    a.playVoice('p1', 'special'); a.playBgm('bgm-battle'); a.playSe('se-hit');
    await flush(); await flush();
    assert.equal(started.length, 0);
    const b = createAudio({ settings: DEFAULT_SETTINGS, ctx, load: async () => new ArrayBuffer(8) });
    b.playVoice('p1', 'special');
    await flush(); await flush(); await new Promise(r => setTimeout(r, 10));
  } finally { process.off('unhandledRejection', onRej); }
  assert.deepEqual(caught, []);
});

test('AudioContext 経路: 声は優先度で上書き、BGM はループして消音で止まる', async () => {
  const { ctx, started } = fakeCtx();
  const a = createAudio({ settings: DEFAULT_SETTINGS, ctx, load: async () => new ArrayBuffer(8) });
  a.unlock();
  a.playVoice('p1', 'attack1'); await flush(); await flush();
  a.playVoice('p2', 'damage1'); await flush(); await flush();
  assert.equal(started.length, 1);
  a.playVoice('p2', 'special'); await flush(); await flush();
  assert.equal(started.length, 2);
  assert.equal(started[0].stopped, true);
  a.playBgm('bgm-battle'); await flush(); await flush();
  const bgm = started[2];
  assert.equal(bgm.loop, true);
  a.setSettings({ ...DEFAULT_SETTINGS, muted: true });
  assert.equal(bgm.stopped, true);
});

test('playVoice は鳴らした声の取っ手(onEnd)を返し、鳴らさなかったときは null', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  const h = a.playVoice('p1', 'special');
  let ended = 0;
  h.onEnd(() => ended++);
  assert.equal(a.playVoice('p2', 'damage1'), null);
  made[0].fire('ended');
  assert.equal(ended, 1);
  a.setSettings({ ...DEFAULT_SETTINGS, muted: true });
  assert.equal(a.playVoice('p1', 'special'), null);
});

test('鳴らせなかった声は終わったことにする(演出が声待ちで止まらない): play() が拒否 / AudioContext が止まっている', async () => {
  const { makeAudio } = fakeAudio({ reject: true });
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  let ended = 0;
  a.playVoice('p1', 'special').onEnd(() => ended++);
  await flush();
  assert.equal(ended, 1);
  const { ctx } = fakeCtx();   // resume していない(suspended)
  const b = createAudio({ settings: DEFAULT_SETTINGS, ctx, load: async () => new ArrayBuffer(8) });
  let ended2 = 0;
  b.playVoice('p1', 'special').onEnd(() => ended2++);
  await flush(); await flush();
  assert.equal(ended2, 1);
});

test('戦闘中は声を切らずに重ね、低優先度の声は省き、スキップで全て止める', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  const opts = { overlap: true };
  a.playVoice('p1', 'attack1', opts);
  a.playVoice('p2', 'special', opts);
  assert.equal(a.playVoice('p3', 'attack2', opts), null);
  assert.deepEqual(made.map(v => v.paused), [false, false]);
  a.stopVoice();
  assert.deepEqual(made.map(v => v.paused), [true, true]);
});

test('stopVoice: 鳴っている声を止め、次の声は優先度に関係なく鳴る', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  a.playVoice('p1', 'special');
  a.stopVoice();
  assert.equal(made[0].paused, true);
  assert.notEqual(a.playVoice('p2', 'select'), null);
  a.stopVoice(); a.stopVoice();   // 鳴っていなくても落ちない
});

test('勝敗のジングルの途中で次の曲を頼むと、ジングルを止めて次の曲が始まる(2026-12-20)', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  a.playBgm('bgm-lose', { loop: false });
  a.playBgm('bgm-home');
  assert.equal(made[0].paused, true);
  assert.equal(made.length, 2);
  assert.equal(made[1].src, 'assets/sound/bgm-home.mp3');
  assert.equal(made[1].paused, false);
});

test('keep の声(ガチャの咆哮)は、ほかの声を止めても止まらず、ほかの声も邪魔しない', () => {
  const { made, makeAudio } = fakeAudio();
  const a = createAudio({ settings: DEFAULT_SETTINGS, makeAudio });
  assert.notEqual(a.playVoice('ogata', 'roar', { overlap: true, keep: true }), null);
  assert.notEqual(a.playVoice('nakata', 'gacha'), null);   // 普通の声は止めない
  a.stopVoice();
  assert.deepEqual(made.map(v => v.paused), [false, true]);
});

test('曲を先に読んでおける(タップしてから読むと始まりが遅れるため)', async () => {
  const { ctx } = fakeCtx();
  const loads = [];
  const a = createAudio({ settings: DEFAULT_SETTINGS, ctx, load: async url => { loads.push(url); return new ArrayBuffer(8); } });
  a.preloadBgm('bgm-opening');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(loads, ['assets/sound/bgm-opening.mp3']);
  a.unlock();
  a.playBgm('bgm-opening');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(loads, ['assets/sound/bgm-opening.mp3']);
  createAudio({ settings: DEFAULT_SETTINGS, makeAudio: fakeAudio().makeAudio }).preloadBgm('bgm-opening');   // 要素で鳴らすときは何もしない
});
