// DOM の基本演出(2026-12-19): Web Animations API で動かし、scope に登録する(倍速・一時停止・スキップに従う)
// 関数は呼んだときだけ DOM に触る(読み込んだだけでは触らない)。計算だけの部分は純粋関数で外に出す(テスト用)

// ---- 純粋関数 ----
export const EASE = {
  out: p => 1 - (1 - p) ** 3,
  inOut: p => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
  linear: p => p,
};
// 揺れの keyframes: 左右に振れながら小さくなる(n 回)
export function shakeFrames(px, n = 6) {
  const frames = [{ transform: 'translate(0, 0)' }];
  for (let i = 0; i < n; i++) {
    const k = px * (1 - i / n) * (i % 2 ? -1 : 1);
    frames.push({ transform: `translate(${k.toFixed(2)}px, ${(k * 0.35).toFixed(2)}px)` });
  }
  frames.push({ transform: 'translate(0, 0)' });
  return frames;
}
// カウントアップの途中の値(整数)。p: 0〜1
export const countValue = (from, to, p, ease = EASE.out) => (p >= 1 ? to : Math.round(from + (to - from) * ease(Math.max(0, p))));
// 3桁ごとのカンマ
export const commas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ---- DOM の演出 ----
// el の位置と大きさ(layer の左上から。CSS px)。transform(演出中の動き・縦持ちで画面を回すこと)の影響を受けない
// getBoundingClientRect は回した後の向きで返るので使わない
const offsetAbs = e => { let x = 0, y = 0; for (; e; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y }; };
export function rectIn(layer, el) {
  const a = offsetAbs(el), b = offsetAbs(layer);
  return { x: a.x - b.x, y: a.y - b.y, w: el.offsetWidth, h: el.offsetHeight };
}
export const centerIn = (layer, el, yRatio = 0.5) => { const r = rectIn(layer, el); return { x: r.x + r.w / 2, y: r.y + r.h * yRatio }; };

// el.animate を scope に登録する。opts.ms は論理時間(倍速は scope が速める)
export function animate(scope, el, frames, { ms, ease = 'ease-out', delay = 0, fill = 'none', composite } = {}) {
  if (!scope.alive() || !el?.animate) return null;
  // 3つ以上の keyframe は、緩急を区間ごとに付ける(全体に付けると、途中の keyframe まで前倒しで進んでしまう)
  const multi = frames.length > 2;
  const fs = multi ? frames.map(f => (f.easing ? f : { ...f, easing: ease })) : frames;
  const a = el.animate(fs, { duration: Math.max(1, ms), easing: multi ? 'linear' : ease, delay, fill, ...(composite ? { composite } : {}) });
  return scope.anim(a);
}

export const fade = (scope, el, { from = 0, to = 1, ms = 200, ease = 'ease-out' } = {}) =>
  animate(scope, el, [{ opacity: from }, { opacity: to }], { ms, ease, fill: 'forwards' });

export const slide = (scope, el, { dx = 0, dy = 0, ms = 240, ease = 'cubic-bezier(.2,.9,.3,1)', back = false } = {}) =>
  animate(scope, el, back
    ? [{ transform: 'translate(0,0)' }, { transform: `translate(${dx}px,${dy}px)`, offset: 0.4 }, { transform: 'translate(0,0)' }]
    : [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], { ms, ease });

export const zoom = (scope, el, { from = 1, to = 1.08, ms = 200, ease = 'ease-out', back = true } = {}) =>
  animate(scope, el, back ? [{ transform: `scale(${from})` }, { transform: `scale(${to})` }, { transform: `scale(${from})` }] : [{ transform: `scale(${from})` }, { transform: `scale(${to})` }], { ms, ease, fill: back ? 'none' : 'forwards' });

// 揺れ: 要素の transform に足す(composite: add)。札の左右反転などの transform を壊さない
export const shake = (scope, el, { px = 6, ms = 220 } = {}) =>
  px > 0 ? animate(scope, el, shakeFrames(px), { ms, ease: 'linear', composite: 'add' }) : null;

// 札を一瞬明るくする
export const glowFlash = (scope, el, { ms = 140, brightness = 2.2 } = {}) =>
  animate(scope, el, [{ filter: `brightness(${brightness})` }, { filter: 'brightness(1)' }], { ms, ease: 'ease-out' });

// 画面全体の光: layer(position が付いた箱)の上に色の板を重ねて、不透明度だけ動かす
export function flash(scope, layer, { color = '#fff', alpha = 0.4, ms = 90 } = {}) {
  if (!(alpha > 0)) return null;
  const d = scope.track(Object.assign(document.createElement('div'), { className: 'fx-flash' }));
  Object.assign(d.style, { position: 'absolute', inset: '0', background: color, opacity: '0', pointerEvents: 'none' });
  layer.append(d);
  const a = animate(scope, d, [{ opacity: alpha }, { opacity: 0 }], { ms, ease: 'ease-out' });
  a?.addEventListener('finish', () => scope.remove(d));
  return a;
}

// 残像: el の見た目を複製して layer に置き、少しずつ遅らせて薄く消す(踏み込みと一緒に使う)
// el と同じ動きをさせたいときは frames を渡す(複製にも同じ動きを遅らせて付ける)
export function afterimage(scope, layer, el, { count = 3, gap = 40, ms = 260, alpha = 0.45, frames = null, frameMs = 380 } = {}) {
  if (!(count > 0)) return;
  const r = rectIn(layer, el);
  for (let i = 1; i <= count; i++) {
    const c = scope.track(el.cloneNode(true));
    Object.assign(c.style, { position: 'absolute', left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, margin: '0', pointerEvents: 'none', opacity: '0' });
    c.classList.add('fx-ghost');
    layer.append(c);
    scope.after(i * gap, () => {
      if (frames) animate(scope, c, frames, { ms: frameMs, ease: 'cubic-bezier(.2,.9,.3,1)' });
      const a = animate(scope, c, [{ opacity: alpha * (1 - (i - 1) / count) }, { opacity: 0 }], { ms, ease: 'ease-out' });
      a?.addEventListener('finish', () => scope.remove(c));
    });
  }
}

// 数のカウントアップ(requestAnimationFrame。時計の論理時間で進む)
export function countUp(scope, el, { from = 0, to, ms = 600, format = commas } = {}) {
  const t0 = scope.clock.time();
  el.textContent = format(from);
  return scope.loop(t => {
    const p = (t - t0) / ms;
    el.textContent = format(countValue(from, to, p));
    return p < 1;
  });
}

// 多段では直前の表示位置から動かし、赤の待ち時間を数え直す
const gauges = new WeakMap();
function moveBar(scope, el, from, to, ms, delay = 0, trail = false) {
  if (!el) return;
  const prev = gauges.get(el);
  let start = 'scaleX(' + from + ')';
  if (prev?.alive()) {
    start = el.ownerDocument?.defaultView?.getComputedStyle(el).transform || el.style.transform;
    prev.cancel();
  }
  el.style.transformOrigin = 'left center';
  const end = 'scaleX(' + to + ')';
  if (trail && to >= from) { el.style.transform = end; return; }
  const run = scope.child();
  gauges.set(el, run);
  run.track({ remove: () => gauges.delete(el) });
  const play = () => {
    const a = animate(run, el, [{ transform: start }, { transform: end }], { ms, ease: trail ? 'ease-in-out' : 'ease-out' });
    el.style.transform = end;
    if (a) a.addEventListener('finish', run.cancel);
    else run.cancel();
  };
  if (delay > 0) {
    el.style.transform = start;
    run.after(delay, play);
  } else play();
}

// ゲージ: 値は 0〜1
export function gauge(scope, bar, trail, { from, to, ms = 220, trailDelay = 280, trailMs = 420 } = {}) {
  if (!scope.alive()) return;
  moveBar(scope, bar, from, to, ms);
  moveBar(scope, trail, from, to, trailMs, trailDelay, true);
}

// 浮き上がる数字(ダメージ・回復)。x, y は layer の中の位置
export function popNumber(scope, layer, { x, y, text, kind = '', maxWidth = Infinity, scale = 1, ms = 900 } = {}) {
  const n = scope.track(Object.assign(document.createElement('div'), { className: `fx-num ${kind}`, textContent: text }));
  layer.append(n);
  scale = Math.min(scale, (maxWidth - 6) / (1.15 * Math.max(1, n.offsetWidth)));
  const half = n.offsetWidth * scale * .58;
  n.style.left = Math.max(half, Math.min(x, layer.clientWidth - half)) + 'px';
  n.style.top = Math.max(n.offsetHeight * (1 + scale * .4), y) + 'px';
  const a = animate(scope, n, [
    { transform: `translate(-50%,-30%) scale(${0.5 * scale})`, opacity: 0 },
    { transform: `translate(-50%,-70%) scale(${1.15 * scale})`, opacity: 1, offset: 0.18 },
    { transform: `translate(-50%,-85%) scale(${scale})`, opacity: 1, offset: 0.7 },
    { transform: `translate(-50%,-115%) scale(${scale})`, opacity: 0 },
  ], { ms, ease: 'ease-out' });
  a?.addEventListener('finish', () => scope.remove(n));
  return n;
}
