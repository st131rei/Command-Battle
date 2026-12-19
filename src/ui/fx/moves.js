// 組み合わせた演出(2026-12-19): 攻撃・会心・多段・全体・反撃・かばう・回復・強化・弱体・倒れる・必殺・勝利・Lv アップ・覚醒
// 舞台(stage)の上で、台本(cues.js)どおりに基本演出(dom.js・canvas.js・cutin.js)を流す。返り値は終わりの時刻(論理時間 ms)
// stage: { root: 揺らす舞台, layer: 演出を重ねる箱(position あり), fxc: createFxCanvas, card(id): 札の要素, bars(id): { bar, trail }, pic(id): カットイン用の立ち絵の要素 }
// ctx: { scope, stage, quality, intensity, overrides: { 演出名: 上書き }, onSe(name), onVoice(id, cue) }
import { resolvePreset } from './presets.js';
import { attackCues, multiCues, specialCues, coverCues, runCues } from './cues.js';
import { animate, shake, glowFlash, flash, afterimage, gauge, popNumber, centerIn, commas } from './dom.js';
import { cutin } from './cutin.js';

const P = (ctx, name) => resolvePreset(name, { quality: ctx.quality, intensity: ctx.intensity, overrides: ctx.overrides?.[name] });

// a の札から b の札へ向かう単位ベクトル
function toward(stage, a, b, dest) {
  const p = centerIn(stage.layer, stage.card(a)), q = dest ?? centerIn(stage.layer, stage.card(b));
  const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d, p, q };
}

export function lungeOf(ctx, from, to, lp, direction) {
  const { stage, scope } = ctx, el = stage.card(from), v = direction ?? toward(stage, from, to);
  const frames = [
    { transform: 'translate(0,0) scale(1)' },
    { transform: `translate(${v.x * lp.dist}px,${v.y * lp.dist}px) scale(${lp.scale})`, offset: 0.4 },
    { transform: 'translate(0,0) scale(1)' },
  ];
  afterimage(scope, stage.layer, el, { ...lp.afterimage, frames, frameMs: lp.ms });
  animate(scope, el, frames, { ms: lp.ms, ease: lp.ease, composite: 'add' });
}

// 着弾: 札の揺れと光・火花・輪・数字・HP・画面の揺れと光・ヒットストップ
export function impactOn(ctx, from, to, hp, { amount, kind = 'dmg', hpFrom, hpTo, dest, grouped, row = 0 } = {}) {
  const { stage, scope } = ctx, el = stage.card(to), c = dest ? { x: dest.x, y: dest.y - el.offsetHeight * 0.1 } : centerIn(stage.layer, el, 0.4);
  if (hp.hitstop > 0) scope.hitstop(hp.hitstop);
  shake(scope, el, hp.shake);
  glowFlash(scope, el, hp.cardFlash);
  if (hp.camera.px > 0) shake(scope, stage.root, hp.camera);
  flash(scope, stage.layer, hp.flash);
  const dir = from ? Math.atan2(c.y - centerIn(stage.layer, stage.card(from)).y, c.x - centerIn(stage.layer, stage.card(from)).x) : -Math.PI / 2;
  stage.fxc?.sparks(c.x, c.y, { ...hp.sparks, dir, spread: Math.PI * 1.3 });
  stage.fxc?.ring(c.x, c.y, hp.ring);
  if (amount != null) popNumber(scope, stage.layer, { x: c.x, y: c.y + row * 38, maxWidth: grouped ? el.offsetWidth : Infinity, text: commas(amount), kind, scale: hp.number.scale, ms: Math.min(hp.number.ms, hp.ms + 110) });
  if (hpFrom != null && stage.bars) { const b = stage.bars(to); gauge(scope, b.bar, b.trail, { from: hpFrom, to: hpTo, ...P(ctx, 'gauge') }); }
  ctx.onSe?.(hp.hitstop > 0 ? 'se-hit-strong' : 'se-hit');
}

function slashOf(ctx, from, to, sp, dest) {
  const v = toward(ctx.stage, from, to, dest);
  ctx.stage.fxc?.slash(v.q.x - v.x * 40 - v.y * 30, v.q.y - v.y * 40 + v.x * 30, v.q.x + v.x * 20 + v.y * 30, v.q.y + v.y * 20 - v.x * 30, sp);
}

export const MOVES = {
  // 単体攻撃。crit: 会心 / counter: 反撃 / hits: 多段の回数(2以上)
  attack(ctx, { from, to, amount, crit = false, counter = false, hits = 1, hpFrom, hpTo }) {
    const lp = P(ctx, 'lunge'), sp = P(ctx, 'slash');
    const hp = P(ctx, crit ? 'crit' : counter ? 'counter' : 'hit'), mp = P(ctx, 'multi');
    if (crit) sp.color = hp.sparks.color;
    const cues = hits > 1 ? multiCues(lp, sp, hp, mp, hits) : attackCues(lp, sp, hp);
    const per = hits > 1 ? Math.round(amount / hits) : amount;
    const step = hits > 1 && hpFrom != null ? (hpFrom - hpTo) / hits : 0;
    ctx.onVoice?.(from, 'attack');
    return runCues(ctx.scope, cues, {
      lunge: () => lungeOf(ctx, from, to, lp),
      slash: () => slashOf(ctx, from, to, sp),
      impact: c => {
        const n = c.n || 0, last = hits <= 1 || n === hits - 1;
        impactOn(ctx, from, to, n ? mp : hp, { row: n % 3, amount: last ? amount - per * (hits - 1) : per, kind: crit && !n ? 'crit' : 'dmg', hpFrom: step ? hpFrom - step * n : hpFrom, hpTo: step ? hpFrom - step * (n + 1) : hpTo });
      },
    });
  },
  // 全体攻撃: 全員に同時に着弾。targets: [{ id, amount, hpFrom, hpTo }]
  allAttack(ctx, { from, targets }) {
    const lp = P(ctx, 'lunge'), sp = P(ctx, 'slash'), hp = P(ctx, 'all');
    ctx.onVoice?.(from, 'attack');
    return runCues(ctx.scope, attackCues(lp, sp, hp), {
      lunge: () => lungeOf(ctx, from, targets[0].id, lp),
      slash: () => { for (const t of targets) slashOf(ctx, from, t.id, sp); },
      impact: () => { targets.forEach((t, i) => impactOn(ctx, from, t.id, i ? { ...hp, camera: { px: 0 }, hitstop: 0 } : hp, { grouped: targets.length > 1, amount: t.amount, hpFrom: t.hpFrom, hpTo: t.hpTo })); },
    });
  },
  // かばう: guard が target の前に滑り込み、guard が受ける
  cover(ctx, { from, target, guard, amount, hpFrom, hpTo }) {
    const cp = P(ctx, 'cover'), lp = P(ctx, 'lunge'), sp = P(ctx, 'slash'), hp = P(ctx, 'hit');
    const { stage, scope } = ctx;
    const g = centerIn(stage.layer, stage.card(guard)), t = centerIn(stage.layer, stage.card(target));
    const dx = (t.x - g.x) * 0.55, dy = (t.y - g.y) * 0.55;
    const dest = { x: g.x + dx, y: g.y + dy };
    return runCues(scope, coverCues(cp, lp, sp, hp), {
      cover: () => {
        animate(scope, stage.card(guard), [{ zIndex: 5 }, { zIndex: 5 }], { ms: cp.dash.ms + hp.ms + 500 });
        animate(scope, stage.card(guard), [{ transform: 'translate(0,0)' }, { transform: `translate(${dx}px,${dy}px)`, offset: 0.35 }, { transform: `translate(${dx}px,${dy}px)`, offset: 0.8 }, { transform: 'translate(0,0)' }],
          { ms: cp.dash.ms + hp.ms + 500, ease: 'cubic-bezier(.2,.9,.3,1)', composite: 'add' });
        scope.after(cp.dash.ms * 0.6, () => stage.fxc?.ring(dest.x, dest.y, { ...cp.shield, radius: cp.shield.radius }));
      },
      lunge: () => lungeOf(ctx, from, target, lp),
      slash: () => slashOf(ctx, from, guard, sp, dest),
      impact: () => impactOn(ctx, from, guard, hp, { dest, amount, hpFrom, hpTo }),
    });
  },
  heal(ctx, { to, amount, hpFrom, hpTo }) {
    const p = P(ctx, 'heal'), { stage, scope } = ctx, el = stage.card(to);
    const c = centerIn(stage.layer, el, 0.4), box = centerIn(stage.layer, el, 0);
    stage.fxc?.rise(box.x - el.offsetWidth / 2, box.y, el.offsetWidth, el.offsetHeight, p.rise);
    animate(scope, el, [{ filter: 'brightness(1)' }, { filter: `brightness(1.4) drop-shadow(0 0 0 ${p.glow.color})`, offset: 0.3 }, { filter: 'brightness(1)' }], { ms: p.glow.ms });
    if (amount != null) popNumber(scope, stage.layer, { x: c.x, y: c.y, text: `+${commas(amount)}`, kind: 'heal', maxWidth: ctx.grouped ? el.offsetWidth : Infinity, ms: p.number.ms });
    if (hpFrom != null && stage.bars) { const b = stage.bars(to); gauge(scope, b.bar, b.trail, { from: hpFrom, to: hpTo, ...P(ctx, 'gauge') }); }
    ctx.onSe?.('se-heal');
    return p.ms;
  },
  buff(ctx, { to, debuff = false }) {
    const p = P(ctx, debuff ? 'debuff' : 'buff'), { stage, scope } = ctx, el = stage.card(to), box = centerIn(stage.layer, el, 0);
    stage.fxc?.rise(box.x - el.offsetWidth / 2, box.y, el.offsetWidth, el.offsetHeight, p.aura);
    animate(scope, el, [{ filter: 'brightness(1)' }, { filter: debuff ? 'brightness(.7) saturate(.6)' : 'brightness(1.3)', offset: 0.3 }, { filter: 'brightness(1)' }], { ms: p.glow.ms });
    ctx.onSe?.(debuff ? 'se-debuff' : 'se-buff');
    return p.ms;
  },
  faint(ctx, { id }) {
    const p = P(ctx, 'faint'), el = ctx.stage.card(id);
    animate(ctx.scope, el, [{ transform: 'translate(0,0)', filter: 'grayscale(0)', opacity: 1 }, { transform: `translate(0,${p.sink}px)`, filter: `grayscale(${p.gray})`, opacity: 0.55 }], { ms: p.ms, ease: 'ease-in', fill: 'forwards' });
    ctx.onVoice?.(id, 'faint');
    ctx.onSe?.('se-faint');
    return p.ms;
  },
  // 必殺: カットイン → 攻撃(targets が複数なら全体)
  special(ctx, { from, name, label = '必殺技', combo = false, targets, mirror = false }) {
    const cp = P(ctx, combo ? 'combo' : 'cutin'), lp = P(ctx, 'lunge'), sp = P(ctx, 'slash'), hp = P(ctx, 'crit');
    const { stage, scope } = ctx;
    ctx.onVoice?.(from, 'special');
    return runCues(scope, specialCues(cp, lp, sp, hp), {
      cutin: () => { cutin(scope, stage.layer, { pic: stage.pic?.(from), label, name, color: cp.color, ms: cp.ms, dim: cp.dim, tilt: cp.tilt, slideMs: cp.slideMs, lines: cp.lines, fxc: stage.fxc, mirror }); ctx.onSe?.(combo ? 'se-combo' : 'se-cutin'); },
      lunge: () => lungeOf(ctx, from, targets[0].id, lp),
      slash: () => { for (const t of targets) slashOf(ctx, from, t.id, sp); },
      impact: () => targets.forEach((t, i) => impactOn(ctx, from, t.id, i ? { ...hp, flash: { alpha: 0 }, hitstop: 0, camera: { px: 0 } } : hp, { grouped: targets.length > 1, amount: t.amount, kind: 'crit', hpFrom: t.hpFrom, hpTo: t.hpTo })),
    });
  },
  victory(ctx, { ids }) {
    const p = P(ctx, 'victory'), { stage, scope } = ctx;
    flash(scope, stage.layer, p.flash);
    for (const id of ids) {
      const c = centerIn(stage.layer, stage.card(id), 0.3);
      stage.fxc?.sparks(c.x, c.y, { ...p.burst, count: Math.round(p.burst.count / ids.length), dir: -Math.PI / 2, spread: Math.PI * 1.2 });
      animate(scope, stage.card(id), [{ transform: 'translate(0,0)' }, { transform: 'translate(0,-10px)', offset: 0.3 }, { transform: 'translate(0,0)' }], { ms: 600, ease: 'ease-out', composite: 'add' });
    }
    ctx.onVoice?.(ids[0], 'victory');
    return p.ms;
  },
  // 育成: Lv アップ(el: 光らせる要素、num: 数字の要素)
  levelUp(ctx, { el, num, from, to }) {
    const p = P(ctx, 'levelUp'), { stage, scope } = ctx, c = centerIn(stage.layer, el, 0.5);
    stage.fxc?.ring(c.x, c.y, p.ring);
    stage.fxc?.sparks(c.x, c.y, { ...p.burst, dir: -Math.PI / 2, spread: Math.PI * 1.4 });
    animate(scope, el, [{ transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.25 }, { transform: 'scale(1)' }], { ms: 420, ease: 'ease-out', composite: 'add' });
    popNumber(scope, stage.layer, { x: c.x, y: c.y - el.offsetHeight * 0.35, text: 'LEVEL UP', kind: 'lvup', ms: p.ms });
    if (num && from != null) { num.textContent = String(from); scope.after(200, () => { num.textContent = String(to); animate(scope, num, [{ transform: 'scale(1.5)', color: '#ffc83d' }, { transform: 'scale(1)' }], { ms: 360, ease: 'ease-out' }); }); }
    ctx.onSe?.('se-buff');
    return p.ms;
  },
  // 覚醒: 暗転 → 光の柱 → 光 → 粒子 → 立ち絵が浮かぶ
  awaken(ctx, { pic, label = '覚醒', step = '' }) {
    const p = P(ctx, 'awaken'), { stage } = ctx, scope = ctx.scope.child(), L = stage.layer;
    const root = scope.track(document.createElement('div'));
    root.className = 'fx-awaken';
    const shade = document.createElement('div'); shade.className = 'fx-awaken-shade'; shade.style.background = `rgba(0,0,0,${p.dim})`;
    const box = document.createElement('div'); box.className = 'fx-awaken-pic'; if (pic) box.append(pic);
    const t = document.createElement('div'); t.className = 'fx-awaken-text'; t.textContent = label;
    const s = document.createElement('div'); s.className = 'fx-awaken-step'; s.textContent = step;
    root.append(shade, box, t, s);
    L.append(root);
    const cx = L.clientWidth / 2;
    animate(scope, shade, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }], { ms: p.ms, fill: 'forwards' });
    scope.after(250, () => stage.fxc?.pillar(cx, p.pillar));
    animate(scope, box, [{ opacity: 0, transform: 'translateY(8%) scale(.96)' }, { opacity: 0, offset: 0.25 }, { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.45 }, { opacity: 1, transform: 'translateY(-1%) scale(1.01)', offset: 0.88 }, { opacity: 0 }], { ms: p.ms, ease: 'ease-out', fill: 'forwards' });
    scope.after(p.ms * 0.4, () => { flash(scope, L, p.flash); stage.fxc?.sparks(cx, L.clientHeight * 0.55, { ...p.burst, dir: -Math.PI / 2, spread: Math.PI * 1.6 }); ctx.onSe?.('se-cutin'); });
    for (const [el, at] of [[t, 0.42], [s, 0.5]]) animate(scope, el, [{ opacity: 0, transform: 'scale(1.8)' }, { opacity: 0, offset: at }, { opacity: 1, transform: 'scale(1)', offset: at + 0.08 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }], { ms: p.ms, ease: 'ease-out', fill: 'forwards' });
    scope.after(p.ms, scope.cancel);
    return p.ms;
  },
};
