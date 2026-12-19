// 演出の土台(2026-12-19): 時計と後始末(scope)。設計: docs/fx/2026-12-18-fx-design.md 4.3・4.4
// 読み込んだだけでは DOM・window に触らない(Node のテストで読み込めるように)

const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// 演出の時計。論理時間(ms)は speed 倍で進み、止めている間(一時停止・ヒットストップ)は進まない
// after(ms, f) は論理時間で ms 後に f を呼ぶ(倍速なら実時間は半分)。返り値の関数で取り消す
export function createClock({ now = defaultNow, setT = (f, ms) => setTimeout(f, ms), clearT = id => clearTimeout(id), speed = 1 } = {}) {
  let rate = speed;
  let base = 0, baseReal = now();   // 最後に速さ・止め方が変わった時点の論理時間と実時間
  let pausedBy = 0;                 // 止めている理由の数(一時停止 1 + ヒットストップの数)
  let userPaused = false;
  const tasks = [];                 // { at, f }(論理時間の順)
  let timer = null;
  const listeners = new Set();

  const time = () => (pausedBy ? base : base + (now() - baseReal) * rate);
  const rebase = () => { base = time(); baseReal = now(); };
  const notify = () => { for (const f of [...listeners]) f(); };

  function arm() {
    if (timer != null) { clearT(timer); timer = null; }
    if (pausedBy || !tasks.length) return;
    const wait = Math.max(0, (tasks[0].at - time()) / rate);
    timer = setT(run, wait);
  }
  function run() {
    timer = null;
    const t = time();
    try {
      while (tasks.length && tasks[0].at <= t + 0.5 && !pausedBy) {
        const task = tasks.shift();
        task.f();
      }
    } finally {
      arm();
    }
  }
  function hold() { rebase(); pausedBy++; arm(); if (pausedBy === 1) notify(); }
  function release() { if (!pausedBy) return; rebase(); pausedBy--; baseReal = now(); arm(); if (!pausedBy) notify(); }

  return {
    time,
    speed: () => rate,
    paused: () => pausedBy > 0,
    setSpeed(s) { if (!(s > 0) || s === rate) return; rebase(); rate = s; arm(); notify(); },
    pause() { if (userPaused) return; userPaused = true; hold(); },
    resume() { if (!userPaused) return; userPaused = false; release(); },
    // ヒットストップ: 実時間で ms だけ止める(倍速でも同じ長さ。止めの気持ちよさは実時間で決まるため)
    hitstop(ms, done) {
      if (!(ms > 0)) return () => {};
      hold();
      const end = () => {
        if (id == null) return;
        clearT(id);
        id = null;
        done?.();
        release();
      };
      let id = setT(end, ms);
      return end;
    },
    after(ms, f) {
      const task = { at: time() + Math.max(0, ms), f };
      const i = tasks.findIndex(x => x.at > task.at);
      tasks.splice(i < 0 ? tasks.length : i, 0, task);
      arm();
      return () => { const k = tasks.indexOf(task); if (k >= 0) { tasks.splice(k, 1); arm(); } };
    },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
  };
}

// 後始末の単位。演出で作った物はすべて scope に登録し、cancel() で一度に片付ける(スキップ・画面遷移・ポップアップを閉じたとき)
// track(x): x.remove() で消える物(要素など) / anim(a): Web Animations の Animation(速さ・一時停止を時計に合わせる)
// after(ms, f): 時計の after / loop(f): 毎フレーム f(論理時間) を呼ぶ。f が false を返したら止まる / child(): 子の scope
export function createScope(clock, parentOwn) {
  let alive = true;
  const items = new Set();   // 片付ける関数
  const tracked = new WeakMap();
  const anims = new Set();
  const syncAnim = a => {
    try {
      if (typeof a.updatePlaybackRate === 'function') a.updatePlaybackRate(clock.speed()); else a.playbackRate = clock.speed();
      if (clock.paused()) { if (a.playState !== 'paused' && a.playState !== 'finished') a.pause?.(); }
      else if (a.playState === 'paused') a.play?.();
    } catch { /* 片付けた後のアニメーションなど */ }
  };
  const offClock = clock.onChange(() => { for (const a of anims) syncAnim(a); });

  const own = undo => { if (!alive) { undo(); return () => {}; } items.add(undo); return () => items.delete(undo); };

  const scope = {
    clock,
    alive: () => alive,
    track(x) {
      if (!tracked.has(x)) tracked.set(x, own(() => scope.remove(x)));
      return x;
    },
    remove(x) {
      tracked.get(x)?.();
      tracked.delete(x);
      x.remove();
    },
    hitstop(ms) {
      if (!alive || !(ms > 0)) return;
      const drop = own(clock.hitstop(ms, () => drop()));
    },
    anim(a) {
      if (!alive) { try { a.cancel(); } catch { /* 無視 */ } return a; }
      anims.add(a); syncAnim(a);
      const drop = own(() => { anims.delete(a); try { a.cancel(); } catch { /* 無視 */ } });
      const forget = () => { anims.delete(a); drop(); };
      a.addEventListener?.('cancel', forget);
      a.addEventListener?.('remove', forget);
      a.addEventListener?.('finish', () => {
        anims.delete(a);
        const fill = a.effect?.getTiming?.().fill;
        if (fill !== 'forwards' && fill !== 'both') drop();
      });
      return a;
    },
    after(ms, f) {
      if (!alive) return () => {};
      let drop = null;
      const cancel = clock.after(ms, () => { drop?.(); if (alive) f(); });
      drop = own(cancel);
      return () => { cancel(); drop(); };
    },
    loop(f, { raf = cb => requestAnimationFrame(cb), caf = id => cancelAnimationFrame(id) } = {}) {
      if (!alive) return () => {};
      let id = null, on = true;
      const sync = () => {
        if (!on || clock.paused()) {
          if (id != null) caf(id);
          id = null;
        } else if (id == null) id = raf(tick);
      };
      const tick = () => {
        id = null;
        if (!on || clock.paused()) return;
        if (f(clock.time()) === false) stop();
        else sync();
      };
      const off = clock.onChange(sync);
      const stop = () => { on = false; off(); sync(); drop(); };
      const drop = own(stop);
      sync();
      return stop;
    },
    child() { return createScope(clock, own); },
    cancel() {
      if (!alive) return;
      alive = false;
      detach?.();
      offClock();
      for (const undo of [...items].reverse()) { try { undo(); } catch { /* 無視 */ } }
      items.clear(); anims.clear();
    },
  };
  let detach;
  detach = parentOwn?.(() => scope.cancel());
  return scope;
}
