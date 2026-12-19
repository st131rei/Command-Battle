// 画面づくりの小さな道具(DOM を触る)。2026-12-16 各画面に同じものがあったのをまとめた
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// 縦持ちで、ページ全体を90度回して横画面にしているか(style.css の「常に横画面」)。
// getBoundingClientRect は回したあとの画面の向きで返るので、位置を計算するときはこれを見て直す
export const turned = () => typeof matchMedia === 'function' && matchMedia('(orientation: portrait)').matches;

const currency = { '星片': 'star-shard', '飴': 'candy', '深層の雫': 'drop', 'メダル': 'medal' };

export function coin(name, amount, sign = '') {
  const icon = el('img');
  icon.alt = name;
  icon.src = 'assets/ui/' + (currency[name] || 'medal') + '-64.png';
  const wrap = el('span', 'coin-amount');
  wrap.append(icon, sign + amount.toLocaleString('ja-JP'));
  return wrap;
}

// 戦闘結果や確認文は文字列のまま受け取り、表示時に金額だけを置き換える。
export function amounts(text) {
  const parts = [];
  let pos = 0;
  for (const m of text.matchAll(/(星片|飴|深層の雫|(?:ウィンター)?メダル) ([+×]?)([\d,]+(?:\.\d+)?)(?![%\d])/g)) {
    parts.push(text.slice(pos, m.index), coin(m[1], Number(m[3].replaceAll(',', '')), m[2]));
    pos = m.index + m[0].length;
  }
  parts.push(text.slice(pos));
  return parts;
}

export function amountEl(tag, cls, text) {
  const node = el(tag, cls);
  node.append(...amounts(text));
  return node;
}
