import { resolvePreset } from './presets.js';
import { animate, centerIn, gauge, zoom } from './dom.js';
import { cutin } from './cutin.js';
import { MOVES, impactOn, lungeOf } from './moves.js';

// shake と number は同じ着弾。全体の発光・揺れは一番強い一発にまとめる。
export function planFx(fx) {
  const numbers = fx.filter(f => f.type === 'number');
  const primary = numbers.find(f => f.kind === 'crit') ?? numbers[0];
  return fx.filter(f => f.type !== 'shake' || !numbers.some(n => n.unit === f.unit))
    .map(f => {
      if (f.type !== 'number' && f.type !== 'shake') return f;
      const grouped = numbers.length > 1;
      const preset = f.kind === 'crit' ? 'crit' : f.kind === 'heal' ? 'heal' : grouped ? 'all' : 'hit';
      return { ...f, preset, grouped, primary: f === primary };
    });
}

export function playBeatFx(ctx, beat, before) {
  const { scope, stage, quality } = ctx;
  // beat.ms はすでに倍速を反映した実時間。時計に渡すのは論理時間。
  const ms = beat.ms * scope.clock.speed();
  const preset = name => resolvePreset(name, { quality });
  for (const [id, change] of before) {
    const bar = stage.card(id).querySelector('.hp > i');
    const trail = scope.track(document.createElement('i'));
    trail.className = 'trail';
    bar.before(trail);
    gauge(scope, bar, trail, { ...preset('gauge'), ...change });
  }
  for (const f of planFx(beat.fx)) {
    const id = f.unit;
    switch (f.type) {
      case 'lunge': {
        const { mirror } = stage.hero(id);
        lungeOf(ctx, id, null, preset('lunge'), { x: 0, y: mirror ? 1 : -1 });
        break;
      }
      case 'cutin': {
        const { mirror, name } = stage.hero(id);
        const combo = f.variant === 'combo';
        const label = `${mirror ? '相手の' : ''}${name}の${combo ? '連携!' : '必殺技'}`;
        cutin(scope, stage.layer, { ...preset(combo ? 'combo' : 'cutin'), ms, mirror, label, name: f.name, pic: stage.pic(id), fxc: stage.fxc });
        break;
      }
      case 'shake':
      case 'number': {
        if (f.preset === 'heal') {
          MOVES.heal({ ...ctx, grouped: f.grouped, overrides: { heal: { number: { ms } } } }, { to: id, amount: f.amount });
          break;
        }
        const p = preset(f.preset);
        p.hitstop = 0;
        if (!f.primary) p.camera.px = p.flash.alpha = 0;
        const { x, y } = centerIn(stage.layer, stage.card(id), .4);
        if (f.kind !== 'poison') stage.fxc.slash(x - 36, y + 32, x + 36, y - 32, { ...preset('slash'), color: p.sparks.color });
        impactOn(ctx, null, id, p, f);
        break;
      }
      case 'aura': MOVES.buff(ctx, { to: id, debuff: f.dir === 'down' }); break;
      case 'revive': zoom(scope, stage.card(id), { to: 1.1, ms: preset('heal').ms }); break;
      case 'down': MOVES.faint({ ...ctx, overrides: { faint: { ms } } }, { id }); break;
      case 'banner': {
        const box = scope.track(document.createElement('div'));
        box.className = 'banner';
        for (const key of ['text', 'sub']) {
          const line = document.createElement('div');
          line.className = 'bn-' + key;
          line.textContent = f[key] || '';
          box.append(line);
        }
        stage.layer.append(box);
        animate(scope, box, [{ opacity: 0, transform: 'scale(1.4)' }, { opacity: 1, transform: 'scale(1)', offset: .12 }, { opacity: 1, offset: .85 }, { opacity: 0 }], { ms, fill: 'forwards' });
        break;
      }
    }
  }
}
