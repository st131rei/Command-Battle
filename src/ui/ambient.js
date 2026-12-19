// Mount in a positioned, isolated host. Call stop when leaving the screen.
// Lights use image percentages (x, y) and seconds per fade.
export function mountAmbient(el, { image, ratio = 16 / 9, lights = [], fog = false, motes = 0 }) {
  function layer(parent, name) {
    const div = document.createElement('div');
    div.className = name;
    parent.append(div);
    return div;
  }
  const root = layer(el, 'ambient');
  root.setAttribute('aria-hidden', 'true');
  const scene = layer(root, 'ambient-scene');
  scene.style.setProperty('--ratio', ratio);
  scene.style.backgroundImage = 'url("' + image + '")';
  lights.forEach(([x, y, seconds], i) => {
    Object.assign(layer(scene, 'ambient-light').style, {
      left: x + '%', top: y + '%', animationDuration: seconds + 's',
      animationDelay: (-i * 2.2) + 's',
    });
  });
  if (fog) layer(scene, 'ambient-fog');

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame, observer, draw;
  if (motes && !(navigator.hardwareConcurrency <= 4)) {
    const canvas = document.createElement('canvas');
    root.append(canvas);
    const ctx = canvas.getContext('2d');
    const particles = Array.from({ length: motes }, () => ({
      x: Math.random() * .9 + .05, y: Math.random(),
      speed: 4 + Math.random() * 8, radius: .55 + Math.random() * .85,
    }));
    let w, h, last;
    observer = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.ceil(w * scale);
      canvas.height = Math.ceil(h * scale);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#bceaff';
    });
    observer.observe(canvas);
    draw = function drawMotes(now) {
      frame = requestAnimationFrame(draw);
      if (!h || now - last < 32) return;
      const dt = last ? Math.min(now - last, 80) / 1000 : 0;
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        p.y = (1 + p.y - dt * p.speed / h) % 1;
        ctx.globalAlpha = .8 * Math.sin(Math.PI * p.y) * (1 - p.x ** 3);
        ctx.beginPath();
        ctx.arc(p.x * w + 7 * Math.sin(p.y * 9), p.y * h, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };
  }
  function sync() {
    cancelAnimationFrame(frame);
    const paused = document.hidden || reduced.matches;
    root.classList.toggle('paused', paused);
    if (!paused && draw) frame = requestAnimationFrame(draw);
  }
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  sync();
  return {
    stop() {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
      root.remove();
    },
  };
}
