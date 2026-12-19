// Canvas 2D の演出の層(2026-12-19): 火花・衝撃の輪・斬撃の線・立ち昇る粒・光の柱
// 舞台(container)に canvas を1枚重ねる。描く物があるときだけ毎フレーム描き、無くなったら止める
// 時刻は scope の時計(論理時間)。倍速・一時停止・ヒットストップに従う

const TAU = Math.PI * 2;

// 粒子1つの位置(純粋関数。テスト用): 初速 v、角度 a、重力 g、経過 t(秒)
export function particleAt(p, t) {
  return { x: p.x + Math.cos(p.a) * p.v * t, y: p.y + Math.sin(p.a) * p.v * t + 0.5 * p.g * t * t };
}

export function createFxCanvas(scope, container, { dprCap = 2 } = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'fx-canvas';
  Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  container.append(cv);
  scope.track(cv);
  const g = cv.getContext('2d');
  let w = 0, h = 0, dpr = 1;
  const fit = () => {
    // 画面を90度回しているとき(縦持ち)も、回す前の大きさで描く(getBoundingClientRect は回した後の向きで返るので使わない)
    dpr = Math.min(dprCap, globalThis.devicePixelRatio || 1);
    w = container.clientWidth; h = container.clientHeight;
    cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
  };
  fit();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  ro?.observe(container);
  scope.track({ remove: () => ro?.disconnect() });

  const items = [];   // { t0, life(ms), draw(g, p 0〜1, sec) }
  let stop = null;
  const add = item => {
    items.push({ ...item, t0: scope.clock.time() });
    if (!stop && scope.alive()) stop = scope.loop(frame);
  };
  function frame(now) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i], ms = now - it.t0;
      if (ms >= it.life) { items.splice(i, 1); continue; }
      g.save(); it.draw(g, Math.max(0, ms) / it.life, Math.max(0, ms) / 1000); g.restore();
    }
    if (!items.length) { g.clearRect(0, 0, w, h); stop = null; return false; }
    return true;
  }

  return {
    canvas: cv,
    count: () => items.length,
    resize: fit,
    clear() { items.length = 0; g.clearRect(0, 0, cv.width, cv.height); },
    // 火花: 点から四方へ飛び散る(gravity で落ちる)。spread: 飛ぶ向きの幅(ラジアン)、dir: 中心の向き
    sparks(x, y, { count = 16, speed = 480, size = 3, life = 380, gravity = 600, color = '#fff', spread = TAU, dir = 0 } = {}) {
      if (!(count > 0)) return;
      const ps = Array.from({ length: count }, () => ({ x, y, a: dir + (Math.random() - 0.5) * spread, v: speed * (0.35 + Math.random() * 0.65), g: gravity, s: size * (0.6 + Math.random() * 0.8) }));
      add({ life, draw: (c, p, t) => {
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = color;
        for (const q of ps) {
          const a = particleAt(q, t), b = particleAt(q, Math.max(0, t - 0.03));
          c.globalAlpha = 1 - p;
          c.lineWidth = q.s * (1 - p * 0.6); c.strokeStyle = color; c.lineCap = 'round';
          c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(a.x, a.y); c.stroke();
        }
      } });
    },
    // 衝撃の輪: 広がりながら薄くなる
    ring(x, y, { radius = 56, ms = 260, width = 3, color = '#fff' } = {}) {
      radius = Math.max(0, Math.min(radius, Math.min(x, y, w - x, h - y) - width / 2));
      add({ life: ms, draw: (c, p) => {
        const e = 1 - (1 - p) ** 3;
        c.globalAlpha = 1 - p; c.strokeStyle = color; c.lineWidth = width * (1 - p * 0.5);
        c.beginPath(); c.arc(x, y, radius * (0.25 + 0.75 * e), 0, TAU); c.stroke();
      } });
    },
    // 斬撃: a → b の方向に、長さ length 倍の弧を素早く引く
    slash(ax, ay, bx, by, { ms = 200, width = 5, length = 1.1, color = '#fff' } = {}) {
      const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = (bx - ax) * length / 2, dy = (by - ay) * length / 2;
      const nx = -dy * 0.25, ny = dx * 0.25;   // 弧のふくらみ
      add({ life: ms, draw: (c, p) => {
        const head = Math.min(1, p * 1.6), tail = Math.max(0, p * 1.6 - 0.6);
        const pt = s => { const u = 1 - s; return { x: u * u * (mx - dx) + 2 * u * s * (mx + nx) + s * s * (mx + dx), y: u * u * (my - dy) + 2 * u * s * (my + ny) + s * s * (my + dy) }; };
        c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        for (const [lw, al] of [[width * 2.4, 0.25], [width, 1]]) {
          c.globalAlpha = al * (1 - tail); c.strokeStyle = color; c.lineWidth = lw;
          c.beginPath();
          for (let i = 0; i <= 12; i++) { const s = tail + (head - tail) * (i / 12); const q = pt(s); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); }
          c.stroke();
        }
      } });
    },
    // 立ち昇る(dir 'up')/沈む(dir 'down')粒: 矩形 x, y, w, h の中から出る(回復・強化・弱体)
    rise(x, y, bw, bh, { count = 20, speed = 120, size = 3, life = 600, color = '#fff', dir = 'up' } = {}) {
      if (!(count > 0)) return;
      const sgn = dir === 'down' ? 1 : -1;
      const ps = Array.from({ length: count }, () => ({ x: x + Math.random() * bw, y: y + (dir === 'down' ? Math.random() * bh * 0.4 : bh * (0.6 + Math.random() * 0.4)), v: speed * (0.5 + Math.random() * 0.7), d: Math.random() * 0.35, s: size * (0.6 + Math.random() * 0.9) }));
      add({ life, draw: (c, p) => {
        c.globalCompositeOperation = 'lighter'; c.fillStyle = color;
        for (const q of ps) {
          const k = Math.max(0, p - q.d) / (1 - q.d);
          if (k <= 0) continue;
          c.globalAlpha = Math.sin(Math.PI * k) * 0.9;
          c.beginPath(); c.arc(q.x, q.y + sgn * q.v * k * life / 1000, q.s, 0, TAU); c.fill();
        }
      } });
    },
    // 光の柱(覚醒など): x を中心に、下から上へ
    pillar(x, { ms = 900, width = 120, color = '#fff' } = {}) {
      add({ life: ms, draw: (c, p) => {
        const grow = Math.min(1, p * 3), fade = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
        const gw = width * (0.4 + 0.6 * grow);
        const grd = c.createLinearGradient(x - gw / 2, 0, x + gw / 2, 0);
        grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, color); grd.addColorStop(1, 'rgba(255,255,255,0)');
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.85 * fade; c.fillStyle = grd;
        c.fillRect(x - gw / 2, h * (1 - grow), gw, h * grow);
      } });
    },
    // 集中線(カットインの背景)
    speedLines(cx, cy, { count = 28, ms = 1100, alpha = 0.35, color = '#fff' } = {}) {
      if (!(count > 0)) return;
      const ls = Array.from({ length: count }, (_, i) => ({ a: (i / count) * TAU + Math.random() * 0.1, r0: 0.35 + Math.random() * 0.25, wd: 1 + Math.random() * 3 }));
      const R = Math.hypot(w, h);
      add({ life: ms, draw: (c, p) => {
        c.globalAlpha = alpha * (p < 0.15 ? p / 0.15 : p > 0.8 ? (1 - p) / 0.2 : 1);
        c.strokeStyle = color;
        const jit = Math.floor(p * 30);   // 線が細かくちらつく
        for (const [i, l] of ls.entries()) {
          if ((i + jit) % 3 === 0) continue;
          c.lineWidth = l.wd;
          c.beginPath(); c.moveTo(cx + Math.cos(l.a) * R * l.r0, cy + Math.sin(l.a) * R * l.r0); c.lineTo(cx + Math.cos(l.a) * R, cy + Math.sin(l.a) * R); c.stroke();
        }
      } });
    },
  };
}
