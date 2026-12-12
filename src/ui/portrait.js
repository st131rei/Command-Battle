// キャラ表示。assets/chars/<charId>.png があれば画像、無ければ色と文字
const COLORS = ['#c0392b', '#2e86de', '#27ae60', '#8e44ad', '#d35400', '#16a085', '#b7950b', '#7f8c8d', '#c2185b'];

function colorOf(friend) {
  let h = 0;
  for (const ch of friend) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function portrait(unit) {
  const box = document.createElement('div');
  box.className = 'portrait';
  const img = document.createElement('img');
  img.alt = unit.name;
  img.src = `assets/chars/${unit.charId}.png`;
  img.addEventListener('error', () => {
    const ph = document.createElement('div');
    ph.className = 'ph';
    ph.style.background = colorOf(unit.friend);
    ph.textContent = `${unit.name} ${unit.rank}`;
    img.replaceWith(ph);
  }, { once: true });
  box.append(img);
  return box;
}
