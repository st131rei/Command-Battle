// 自前のアイコン(2026-12-15 UI 大改善)。24×24 の線画。currentColor で描くので、文字の色で色が変わる
// 値は SVG の path の d 属性(複数の線は1つの d に続けて書く)
export const ICONS = {
  home: 'M3 11 12 3.5 21 11M5.5 9v11h5v-6h3v6h5V9',
  gacha: 'M12 2.5l2.6 6.1 6.4.6-4.9 4.3 1.5 6.4L12 16.6 6.4 19.9l1.5-6.4L3 9.2l6.4-.6z',
  chara: 'M12 12.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM3.5 21c.8-4.4 4.2-6.5 8.5-6.5s7.7 2.1 8.5 6.5',
  team: 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM16.5 10a3 3 0 1 0 0-6M1.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16.5 14c3 .2 5.3 2 5.8 5.5',
  battle: 'M4 3.5l9 9M3.5 4V8l9.5 9.5M20 3.5l-9 9M20.5 4V8L11 17.5M6 16l-3 3 2 2 3-3M18 16l3 3-2 2-3-3',
  news: 'M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0',
  friends: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.5-5.5 1.6 0 3 .4 4.1 1.2M18 13v7M14.5 16.5h7',
  menu: 'M4 6.5h16M4 12h16M4 17.5h16',
  close: 'M6 6l12 12M18 6 6 18',
};

const NS = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `n-ic n-ic-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', ICONS[name] || '');
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.9');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  svg.append(p);
  return svg;
}

// キャラごとの覚醒石の絵(2026-12-15、scripts/make-awaken-stones.ps1 で作る)
export const awakenStoneSrc = charId => `assets/ui/awaken/${charId}.png`;
export function awakenStone(charId) {
  const img = document.createElement('img');
  img.className = 'n-awk';
  img.alt = '覚醒石';
  img.src = awakenStoneSrc(charId);
  img.addEventListener('error', () => { img.style.visibility = 'hidden'; }, { once: true });
  return img;
}
