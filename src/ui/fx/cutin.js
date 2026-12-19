// カットイン(2026-12-19): 画面を暗くし、斜めの帯に立ち絵と技名を滑り込ませる。背景に集中線(Canvas)
// pic: 帯に入れる立ち絵の要素(portrait() の戻り値など)。fxc: createFxCanvas の戻り値(無ければ集中線なし)
import { animate } from './dom.js';

export function cutin(scope, layer, { pic = null, label = '', name = '', color = '#ff6a00', ms = 1100, dim = 0.55, tilt = -6, slideMs = 180, lines = null, fxc = null, mirror = false } = {}) {
  ms = Math.max(1, ms);
  scope = scope.child();
  const root = scope.track(document.createElement('div'));
  root.className = 'fx-cutin';
  const shade = document.createElement('div');
  shade.className = 'fx-cutin-shade';
  shade.style.background = `rgba(0,0,0,${dim})`;
  const band = document.createElement('div');
  band.className = 'fx-cutin-band';
  band.style.setProperty('--ci-color', color);
  band.style.transform = `rotate(${tilt}deg)`;
  const picBox = document.createElement('div');
  picBox.className = 'fx-cutin-pic';
  if (pic) picBox.append(pic);
  const text = document.createElement('div');
  text.className = 'fx-cutin-text';
  const l = document.createElement('div'); l.className = 'fx-cutin-label'; l.textContent = label;
  const n = document.createElement('div'); n.className = 'fx-cutin-name'; n.textContent = name;
  text.append(l, n);
  band.append(picBox, text);
  root.append(shade, band);
  if (mirror) root.classList.add('mirror');
  layer.append(root);

  const out = Math.min(220, ms * 0.2);
  const from = mirror ? 110 : -110;
  animate(scope, shade, [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { ms, ease: 'linear', fill: 'forwards' });
  animate(scope, band, [
    { transform: `translateX(${from}%) rotate(${tilt}deg)`, opacity: 1 },
    { transform: `translateX(0) rotate(${tilt}deg)`, opacity: 1, offset: Math.min(1 - out / ms, Math.max(0, slideMs / ms)) },
    { transform: `translateX(${mirror ? 3 : -3}%) rotate(${tilt}deg)`, opacity: 1, offset: 1 - out / ms },
    { transform: `translateX(${-from}%) rotate(${tilt}deg)`, opacity: 0 },
  ], { ms, ease: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' });
  // 立ち絵は帯より少し遅れて、反対向きに少し動く(奥行き)
  animate(scope, picBox, [{ transform: `translateX(${mirror ? -12 : 12}%)` }, { transform: 'translateX(0)' }], { ms: ms * 0.9, ease: 'ease-out' });
  // 技名は一瞬大きく出て収まる
  animate(scope, n, [{ transform: 'scale(1.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.25 }, { transform: 'scale(1)', opacity: 1 }], { ms: ms * 0.5, ease: 'ease-out', fill: 'forwards' });
  if (fxc && lines) fxc.speedLines(layer.clientWidth / 2, layer.clientHeight / 2, { ...lines, ms });
  scope.after(ms, scope.cancel);
  return root;
}
