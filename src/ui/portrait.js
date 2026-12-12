import { CHARACTERS } from '../data/characters.js';

// キャラ表示。assets/chars/<charId>.jpg があれば画像、無ければ色と文字
// mode: 'bust' = 上半身全体 / 'face' = 顔を中心に拡大して切り抜き
const COLORS = ['#c0392b', '#2e86de', '#27ae60', '#8e44ad', '#d35400', '#16a085', '#b7950b', '#7f8c8d', '#c2185b'];
const DEFAULT_FACE = { x: 50, y: 22 };

export const faceOf = charId => ({ ...(CHARACTERS[charId]?.face || DEFAULT_FACE) });
export const flipOf = charId => CHARACTERS[charId]?.flip === true;

function colorOf(friend) {
  let h = 0;
  for (const ch of friend) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function portrait(unit, mode = 'bust') {
  const box = document.createElement('div');
  box.className = `portrait ${mode}`;
  const pic = document.createElement('div');
  pic.className = 'pic';
  box.append(pic);

  const src = `assets/chars/${unit.charId}.jpg`;
  const probe = new Image();
  probe.addEventListener('load', () => {
    pic.style.backgroundImage = `url("${src}")`;
    if (mode === 'face') {
      const f = faceOf(unit.charId);
      pic.style.backgroundSize = '250%';
      pic.style.backgroundPosition = `${f.x}% ${f.y}%`;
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
