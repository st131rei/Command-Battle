// 演出の設定値(2026-12-19)。設計: docs/fx/2026-12-18-fx-design.md 4.5
// 時間は ms(論理時間。倍速なら速く進む)、大きさは CSS px(演出を出す舞台の px)。DOM に触らない
// 演出プレビュー画面で変えた値は、この形のまま書き出せる

// 色は役割で持つ(キャラ・技ごとに上書きできる)。値に役割の名前を書くと、その色になる
export const ROLE_COLORS = { attack: '#ff6a3d', heal: '#3ddc84', buff: '#ffc83d', debuff: '#9b6bff', crit: '#fff2a8', combo: '#3ff0ff', cover: '#7fd8ff' };

// 品質の段階。particles: 粒子の数に掛ける / afterimage: 残像を出すか / dprCap: Canvas の解像度の上限 / motion: 揺れ・移動の幅に掛ける
export const QUALITY = {
  high: { particles: 1, afterimage: true, dprCap: 2, motion: 1 },
  low: { particles: 0.35, afterimage: false, dprCap: 1, motion: 1 },
  off: { particles: 0, afterimage: false, dprCap: 1, motion: 0.3 },
};
// 画面全体のフラッシュの濃さの上限(強い点滅は目に悪い。強さを上げてもここで止める)
export const MAX_FLASH = 0.6;

export const PRESETS = {
  // 踏み込み: 相手のほうへ dist px 出て戻る。残像は踏み込みの間だけ
  lunge: { ms: 380, ease: 'cubic-bezier(.2,.9,.3,1)', dist: 26, scale: 1.06, afterimage: { count: 3, gap: 40, ms: 260, alpha: 0.45 } },
  // 斬撃の線: 攻撃する側から当たる側へ
  slash: { ms: 200, delay: 120, width: 5, length: 1.1, color: 'attack' },
  // 当たり: 札の揺れ・札の白い光・火花・衝撃の輪・数字。camera は舞台全体の揺れ、flash は画面全体の光
  hit: {
    ms: 450,
    shake: { px: 6, ms: 220 },
    cardFlash: { ms: 140, brightness: 2.2 },
    camera: { px: 0, ms: 200 },
    flash: { alpha: 0, ms: 80, color: '#ffffff' },
    sparks: { count: 16, speed: 480, size: 3, life: 380, gravity: 600, color: 'attack' },
    ring: { radius: 56, ms: 260, width: 3, color: 'attack' },
    hitstop: 0,
    number: { scale: 1, ms: 1300 },   // 2026-12-20 数字が読めるように長く(前は札の揺れに合わせて 0.56 秒で消えていた)
  },
  crit: {
    extends: 'hit',
    hitstop: 70,
    shake: { px: 12, ms: 300 },
    camera: { px: 7, ms: 260 },
    flash: { alpha: 0.35, ms: 90 },
    sparks: { count: 40, speed: 720, size: 4, color: 'crit' },
    ring: { radius: 110, width: 5, color: 'crit' },
    number: { scale: 1.5 },
  },
  // 多段攻撃の2発目以降: 短く小さく
  multi: { extends: 'hit', ms: 220, shake: { px: 4, ms: 140 }, sparks: { count: 8 }, ring: { radius: 36 } },
  // 全体攻撃: 舞台を揺らす
  all: { extends: 'hit', camera: { px: 5, ms: 240 }, ring: { radius: 80 } },
  // 反撃: 白い火花で「返した」ことを分ける
  counter: { extends: 'hit', sparks: { color: '#ffffff' }, ring: { color: '#ffffff' } },
  // かばう: かばう札が対象の前へ滑り込み、盾の輪が出る
  cover: { ms: 420, dash: { ms: 240 }, shield: { radius: 46, ms: 380, width: 4, color: 'cover' } },
  heal: { ms: 600, rise: { count: 18, speed: 90, size: 3, life: 700, color: 'heal' }, glow: { ms: 500, alpha: 0.5, color: 'heal' }, number: { scale: 1, ms: 1300 } },
  buff: { ms: 600, aura: { dir: 'up', count: 22, speed: 160, size: 3, life: 600, color: 'buff' }, glow: { ms: 450, alpha: 0.35, color: 'buff' } },
  debuff: { extends: 'buff', aura: { dir: 'down', color: 'debuff' }, glow: { color: 'debuff' } },
  faint: { ms: 520, sink: 14, gray: 0.9 },
  // カットイン: 暗くする・帯が斜めに滑り込む・集中線
  cutin: { ms: 1100, dim: 0.55, color: '#ff6a00', tilt: -6, slideMs: 180, lines: { count: 28, alpha: 0.35, color: '#ffffff' } },
  combo: { extends: 'cutin', color: '#1aa3ff' },
  victory: { ms: 1400, flash: { alpha: 0.5, ms: 160, color: '#ffffff' }, burst: { count: 60, speed: 600, size: 4, life: 900, gravity: 300, color: 'buff' } },
  // 数のカウントアップ・ゲージ(減った分を赤く残して遅れて縮める)
  countUp: { ms: 600 },
  gauge: { ms: 220, trailDelay: 280, trailMs: 420, trailColor: '#ff5a5a' },
  // 育成
  levelUp: { ms: 1000, burst: { count: 30, speed: 420, size: 3, life: 700, gravity: 200, color: 'buff' }, ring: { radius: 90, ms: 420, width: 4, color: 'buff' } },
  awaken: { ms: 2400, dim: 0.7, pillar: { ms: 900, width: 120, color: 'buff' }, burst: { count: 80, speed: 640, size: 4, life: 1100, gravity: 160, color: 'buff' }, flash: { alpha: 0.6, ms: 180, color: '#ffffff' } },
};

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) out[k] = isObj(v) && isObj(a?.[k]) ? merge(a[k], v) : (isObj(v) ? merge({}, v) : v);
  return out;
}
// 中の値を1つずつ直す(key, value, 親の key) → 新しい値
function mapDeep(o, f, parent = '') {
  const out = {};
  for (const [k, v] of Object.entries(o)) out[k] = isObj(v) ? mapDeep(v, f, k) : f(k, v, parent);
  return out;
}

// name の演出の設定値を作る: extends をたどって重ね → overrides を重ね → 品質・強さを掛け → 色の名前を色にする
export function resolvePreset(name, { overrides = null, quality = 'high', intensity = 1, presets = PRESETS } = {}) {
  const chain = [];
  for (let n = name; n; n = presets[n].extends) {
    if (!presets[n]) throw new Error(`知らない演出: ${n}`);
    if (chain.includes(n)) throw new Error(`extends が輪になっています: ${[...chain, n].join(' → ')}`);
    chain.push(n);
  }
  let p = {};
  for (const n of chain.reverse()) p = merge(p, presets[n]);
  delete p.extends;
  if (overrides) p = merge(p, overrides);
  const q = QUALITY[quality] || QUALITY.high;
  const k = Math.max(0, intensity);
  p = mapDeep(p, (key, v, parent) => {
    if (typeof v === 'number') {
      if (key === 'count') return parent === 'afterimage' ? (q.afterimage ? Math.round(v * k) : 0) : Math.round(v * q.particles * k);
      if (key === 'px' || key === 'dist') return v * q.motion * k;
      if (key === 'alpha' && parent === 'flash') return Math.min(MAX_FLASH, v * k * (q.motion < 1 ? q.motion : 1));
    }
    if ((key === 'color' || key === 'trailColor') && typeof v === 'string' && ROLE_COLORS[v]) return ROLE_COLORS[v];
    return v;
  });
  return { ...p, quality: QUALITY[quality] ? quality : 'high', dprCap: q.dprCap };
}
