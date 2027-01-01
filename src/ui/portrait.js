import { CHARACTERS } from '../data/characters.js';
import { costumeImg } from '../data/cosmetics.js';

// キャラ表示。assets/chars/<charId>.jpg があれば画像、無ければ色と文字
// mode: 'bust' = 上半身全体 / 'face' = 顔を中心に拡大して切り抜き
const COLORS = ['#c0392b', '#2e86de', '#27ae60', '#8e44ad', '#d35400', '#16a085', '#b7950b', '#7f8c8d', '#c2185b'];
const DEFAULT_FACE = { x: 55, y: 17 };
// 顔の中心(画像の幅・高さに対する %)。2026-12-14 絵を見て決めた(全員同じ位置だと顔が外れるキャラがいた)
const FACES = {
  'matsumura-ssr-dog': [58, 19], 'matsumura-ssr-dog-rage': [55, 34], 'allen': [72, 42],   // 逆鱗の絵・アレン(普通の絵の右下の犬)
  'kazuma-sr': [58, 14], 'kazuma-ssr': [59, 15], 'kinpara-sr': [60, 21], 'kinpara-ssr': [53, 23], 'kinpara-ssr-bd': [52, 22],
  'matsumura-sr': [59, 15], 'matsumura-ssr': [62, 14], 'nakata-sr': [64, 17], 'nakata-ssr': [44, 17],
  'naoto-sr': [59, 21], 'naoto-ssr': [61, 15], 'naoto-ssr-bd': [57, 21], 'ogata-sr': [47, 18], 'ogata-ssr': [50, 19], 'ogata-ssr-post': [56, 17],
  'sugai-sr': [59, 22], 'sugai-ssr': [61, 15], 'usukura-sr': [57, 20], 'usukura-ssr': [56, 15],
  'yamaguchi-sr': [57, 22], 'yamaguchi-ssr': [50, 20], 'yamaguchi-ssr-bb': [62, 23],
  // 限定キャラ(2026-12-16): 絵が来るまで元のキャラと同じ位置。絵を置いたら見て直す
  'sugai-ssr-w1': [61, 15], 'kinpara-sr-w1': [60, 21],
  'kazuma-ssr-bd': [59, 15],   // 2027-01-03: 絵が来るまでかずま SSR と同じ位置
  // レイド dog1 の犬(2026-12-25)
  // まつむら〈ドッグトレーナー〉のコスチューム(2026-12-31。絵を見て決めた)
  'c-matsumura-ssr-dog-kigurumi': [33, 17], 'c-matsumura-ssr-dog-kigurumi-rage': [56, 34],
  'c-matsumura-ssr-dog-showdog': [55, 39], 'c-matsumura-ssr-dog-showdog-rage': [57, 25],
  'c-matsumura-ssr-dog-reverse': [31, 28], 'c-matsumura-ssr-dog-reverse-rage': [48, 31],
  'boss-dog1': [56, 20], 'dog-chihuahua': [50, 28], 'dog-shiba': [46, 20], 'dog-dachs': [52, 17], 'dog-pome': [55, 24],
};
const FACE_ZOOM = 2.2;    // 顔アイコンは幅の 2.2 倍に拡大(2.5 だと顎が切れた)
const ASPECT = 1.5;              // 絵は 2:3(縦長)

export const faceOf = charId => {
  const f = CHARACTERS[charId]?.face || (FACES[charId] && { x: FACES[charId][0], y: FACES[charId][1] }) || DEFAULT_FACE;
  return { ...f };
};
// 正方形の枠で、顔の中心が枠の真ん中に来る background-position(%)
export function facePosition(charId) {
  const f = faceOf(charId), z = FACE_ZOOM, h = z * ASPECT;
  const clamp = v => Math.max(0, Math.min(100, v));
  return { x: clamp((f.x / 100 * z - 0.5) / (z - 1) * 100), y: clamp((f.y / 100 * h - 0.5) / (h - 1) * 100) };
}
// 絵を出すためのキャラの形(CHARACTERS の中身と charId)
export const unitOf = id => ({ ...CHARACTERS[id], charId: id });
export const flipOf = charId => CHARACTERS[charId]?.flip === true;

function colorOf(friend) {
  let h = 0;
  for (const ch of friend) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

// コスチューム(2026-12-16): charId → 絵の場所('' なら元の絵)。バトルの札(unit.side がある)には使わない
let costumeSource = () => '';
export const setCostumeSource = fn => { costumeSource = typeof fn === 'function' ? fn : () => ''; };

// 絵の場所: バトルの札(side がある)はそのユニットのコスチューム、メニューの画面は自分が使っているコスチューム、無ければ元の絵
// 逆鱗: コスチュームに逆鱗の絵があればそれ(2026-12-31)
export const portraitSrc = unit => unit.rage ? (unit.side && costumeImg(unit.costume, unit.charId, true)) || 'assets/chars/matsumura-ssr-dog-rage.jpg'
  : (unit.side ? costumeImg(unit.costume, unit.charId) : costumeSource(unit.charId)) || `assets/chars/${unit.charId}.jpg`;
// 顔の位置: 絵ごとの位置(コスチューム)があればそれ
const srcKey = src => /^assets\/chars\/(.+)\.jpg$/.exec(src)?.[1];

// opts.face = 顔の位置のキー(FACES)、opts.src = 絵の場所(アレンは普通の絵から犬を切り抜く)
export function portrait(unit, mode = 'bust', opts = {}) {
  const box = document.createElement('div');
  box.className = `portrait ${mode}`;
  const pic = document.createElement('div');
  pic.className = 'pic';
  box.append(pic);

  const src = opts.src ?? portraitSrc(unit);
  const faceKey = opts.face ?? (FACES[srcKey(src)] ? srcKey(src) : unit.rage ? 'matsumura-ssr-dog-rage' : unit.charId);
  const probe = new Image();
  probe.addEventListener('load', () => {
    pic.style.backgroundImage = `url("${src}")`;
    if (mode === 'face') {
      const f = facePosition(faceKey);
      pic.style.backgroundSize = `${FACE_ZOOM * 100}%`;
      pic.style.backgroundPosition = `${f.x.toFixed(1)}% ${f.y.toFixed(1)}%`;
    }
    if (flipOf(unit.charId)) pic.style.transform = 'scaleX(-1)';
  }, { once: true });
  probe.addEventListener('error', () => {
    const ph = document.createElement('div');
    ph.className = 'ph';
    ph.style.background = colorOf(unit.friend);
    ph.textContent = mode === 'face' ? unit.name.slice(-2) : `${unit.name} ${unit.rank}`;
    pic.replaceWith(ph);
  }, { once: true });
  probe.src = src;
  return box;
}
