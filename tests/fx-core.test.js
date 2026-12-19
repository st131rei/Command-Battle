import { gauge, flash } from '../src/ui/fx/dom.js';
import { cutin } from '../src/ui/fx/cutin.js';
import { MOVES } from '../src/ui/fx/moves.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClock, createScope } from '../src/ui/fx/core.js';

// 手で進める時計(本物の時刻とタイマーの代わり)
function fakeTime() {
  let now = 0, seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setT: (f, ms) => { const id = ++seq; timers.set(id, { f, at: now + Math.max(0, ms) }); return id; },
    clearT: id => timers.delete(id),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        now = due[1].at; timers.delete(due[0]); due[1].f();
      }
      now = end;
    },
    pending: () => timers.size,
  };
}
const clockOn = (t, o = {}) => createClock({ now: t.now, setT: t.setT, clearT: t.clearT, ...o });

test('時計: 倍速なら論理時間は2倍で進む', () => {
  const t = fakeTime(), c = clockOn(t, { speed: 2 });
  t.advance(100);
  assert.equal(c.time(), 200);
  c.setSpeed(1);
  t.advance(100);
  assert.equal(c.time(), 300);
});

test('時計: 止めている間は進まない', () => {
  const t = fakeTime(), c = clockOn(t);
  t.advance(50); c.pause(); t.advance(1000); c.resume(); t.advance(50);
  assert.equal(c.time(), 100);
});

test('時計: after は論理時間で呼ぶ(倍速なら半分の実時間)', () => {
  const t = fakeTime(), c = clockOn(t, { speed: 2 });
  const got = [];
  c.after(300, () => got.push('a'));
  c.after(100, () => got.push('b'));
  t.advance(49); assert.deepEqual(got, []);
  t.advance(1); assert.deepEqual(got, ['b']);
  t.advance(100); assert.deepEqual(got, ['b', 'a']);
});

test('時計: 止めている間は after を呼ばず、再開したら残りの時間で呼ぶ', () => {
  const t = fakeTime(), c = clockOn(t);
  let hit = 0;
  c.after(100, () => hit++);
  t.advance(60); c.pause(); t.advance(500);
  assert.equal(hit, 0);
  c.resume(); t.advance(39); assert.equal(hit, 0);
  t.advance(1); assert.equal(hit, 1);
});

test('時計: ヒットストップは実時間で止め、外側の一時停止と重なっても正しく戻る', () => {
  const t = fakeTime(), c = clockOn(t);
  c.hitstop(70);
  t.advance(70);
  assert.equal(c.time(), 0);
  t.advance(30);
  assert.equal(c.time(), 30);
  // ヒットストップ中に一時停止 → ヒットストップが終わっても止まったまま
  c.hitstop(50); c.pause(); t.advance(100);
  assert.equal(c.paused(), true);
  c.resume(); t.advance(10);
  assert.equal(c.time(), 40);
});

test('時計: 取り消した after は呼ばない。変化を知らせる', () => {
  const t = fakeTime(), c = clockOn(t);
  let hit = 0, changes = 0;
  const off = c.onChange(() => changes++);
  const cancel = c.after(10, () => hit++);
  cancel(); t.advance(20);
  assert.equal(hit, 0);
  c.setSpeed(2); c.pause(); c.resume();
  assert.equal(changes, 3);
  off(); c.setSpeed(1);
  assert.equal(changes, 3);
});

test('scope: cancel で要素・タイマー・アニメーション・ループ・子の scope をまとめて片付ける', () => {
  const t = fakeTime(), c = clockOn(t);
  const s = createScope(c);
  const removed = [], cancelled = [];
  s.track({ remove: () => removed.push('el') });
  s.anim({ cancel: () => cancelled.push('anim'), addEventListener() {}, playbackRate: 1 });
  let ran = 0;
  s.after(100, () => ran++);
  let looped = 0;
  s.loop(() => { looped++; return true; }, { raf: f => t.setT(f, 16), caf: t.clearT });
  const child = s.child();
  child.track({ remove: () => removed.push('child') });
  s.cancel();
  t.advance(500);
  assert.deepEqual(removed.sort(), ['child', 'el']);
  assert.deepEqual(cancelled, ['anim']);
  assert.equal(ran, 0);
  assert.equal(looped, 0);
  assert.equal(s.alive(), false);
  assert.equal(t.pending(), 0);
  // 片付けた後に足したものは、すぐ片付ける
  s.track({ remove: () => removed.push('late') });
  assert.ok(removed.includes('late'));
});

test('scope: アニメーションの速さと一時停止を時計に合わせる', () => {
  const t = fakeTime(), c = clockOn(t, { speed: 2 });
  const s = createScope(c);
  const a = { playbackRate: 1, playState: 'running', cancel() {}, addEventListener() {}, pause() { this.playState = 'paused'; }, play() { this.playState = 'running'; } };
  s.anim(a);
  assert.equal(a.playbackRate, 2);
  c.pause(); assert.equal(a.playState, 'paused');
  c.resume(); assert.equal(a.playState, 'running');
  c.setSpeed(1); assert.equal(a.playbackRate, 1);
});


test('例外の後も予約が動く', () => {
  const t = fakeTime(), c = clockOn(t);
  let done = false;
  c.after(0, () => { throw Error('失敗'); });
  c.after(100, () => { done = true; });
  assert.throws(() => t.advance(0), /失敗/);
  t.advance(100);
  assert.ok(done);
});

test('終了した forwards も解除する', () => {
  const s = createScope(clockOn(fakeTime()));
  const a = new EventTarget();
  a.effect = { getTiming: () => ({ fill: 'forwards' }) };
  let calls = 0;
  a.cancel = () => calls++;
  s.anim(a);
  a.dispatchEvent(new Event('finish'));
  s.cancel();
  assert.equal(calls, 1);
});

test('子の解除後は親から呼ばない', t => {
  const parent = createScope(clockOn(fakeTime())), child = parent.child();
  const cancel = t.mock.method(child, 'cancel');
  child.cancel();
  parent.cancel();
  assert.equal(cancel.mock.callCount(), 1);
});

test('解除したヒットストップは一時停止に干渉しない', () => {
  const t = fakeTime(), c = clockOn(t), s = createScope(c);
  s.hitstop(70);
  assert.ok(c.paused());
  c.pause();
  s.cancel();
  assert.equal(t.pending(), 0);
  t.advance(100);
  assert.ok(c.paused());
  c.resume();
  assert.ok(!c.paused());
});

test('一時停止中はフレームを予約しない', () => {
  const t = fakeTime(), c = clockOn(t), s = createScope(c);
  let draws = 0;
  s.loop(() => { draws++; return false; }, { raf: f => t.setT(f, 16), caf: t.clearT });
  c.pause();
  t.advance(100);
  assert.equal(draws, 0);
  c.resume();
  t.advance(16);
  assert.equal(draws, 1);
});

function fakeElement() {
  return {
    style: { setProperty() {} }, append() {}, removed: 0, remove() { this.removed++; },
    animations: [],
    animate(frames, opts) {
      const a = Object.assign(new EventTarget(), { frames, opts, cancel() { this.cancelled = true; } });
      this.animations.push(a);
      return a;
    },
  };
}

test('多段は最後の着弾から赤を縮める', () => {
  const t = fakeTime(), s = createScope(clockOn(t)), bar = fakeElement(), trail = fakeElement();
  gauge(s, bar, trail, { from: 1, to: 0.8 });
  t.advance(160);
  gauge(s, bar, trail, { from: 0.8, to: 0.6 });
  t.advance(160);
  assert.equal(trail.animations.length, 0);
  assert.ok(bar.animations[0].cancelled);
  t.advance(120);
  assert.equal(trail.animations.length, 1);
  assert.equal(trail.animations[0].frames[0].transform, 'scaleX(1)');
  assert.equal(trail.style.transform, 'scaleX(0.6)');
  assert.equal(trail.animations[0].opts.fill, 'none');
});

test('かばうの斬撃と火花は移動先に出す', () => {
  const t = fakeTime(), scope = createScope(clockOn(t));
  const card = x => ({ offsetLeft: x, offsetTop: 0, offsetWidth: 0, offsetHeight: 0 });
  let slash, sparks;
  const stage = { card, layer: card(0), fxc: { ring() {}, slash(x) { slash = x; }, sparks(x) { sparks = x; } } };
  MOVES.cover({ scope, stage, quality: 'low' }, { from: -200, guard: 0, target: 200 });
  t.advance(2000);
  assert.equal(Math.round(sparks), 110);
  assert.equal(Math.round(slash), 70);
});

function fakeDocument(t) {
  const elements = [];
  globalThis.document = { createElement() { const el = fakeElement(); elements.push(el); return el; } };
  t.after(() => { delete globalThis.document; });
  return elements;
}

test('自然終了した光は再度削除しない', t => {
  const els = fakeDocument(t), s = createScope(clockOn(fakeTime()));
  flash(s, fakeElement()).dispatchEvent(new Event('finish'));
  s.cancel();
  assert.equal(els[0].removed, 1);
});

test('短いカットインでも offset は昇順', t => {
  const els = fakeDocument(t), s = createScope(clockOn(fakeTime()));
  for (const ms of [0, 200]) cutin(s, fakeElement(), { ms });
  for (const a of els.flatMap(e => e.animations)) {
    let prev = 0;
    for (const { offset } of a.frames) {
      if (offset == null) continue;
      assert.ok(offset >= prev && offset <= 1);
      prev = offset;
    }
  }
});
