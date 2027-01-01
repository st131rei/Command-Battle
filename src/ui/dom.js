// 画面づくりの小さな道具(DOM を触る)。2026-12-16 各画面に同じものがあったのをまとめた
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// レア度の札(SSR・SR・R)。text を変えるときだけ渡す
export const rankTag = (rank, text = rank) => el('span', 'rk ' + rank.toLowerCase(), text);
const currency = { '星片': 'star-shard', '飴': 'candy', '聖晶': 'shard', '深層の雫': 'drop', 'メダル': 'medal' };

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
  for (const m of text.matchAll(/(星片|飴|聖晶|深層の雫|(?:ウィンター)?メダル) ([+×]?)([\d,]+(?:\.\d+)?)(?![%\d])/g)) {
    const between = text.slice(pos, m.index);
    // 絵どうしの間の「・」は絵の横で汚れのように見えるので、すき間にする
    parts.push(between === '・' && pos ? '\u3000' : between, coin(m[1], Number(m[3].replaceAll(',', '')), m[2]));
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

// 押した直後のしばらくの押しを捨てる道具(2回押しの2回目を拾わないように)。hold() から ms の間は held() が true
export function tapGuard(ms) {
  let until = 0;
  return { hold() { until = Date.now() + ms; }, held: () => Date.now() < until };
}

// held() の間、selector の中への click を受け手に届けない(捕捉で止める)。画面を出した直後の押しを、新しい画面のボタンが拾わないように
export function blockEarlyClicks(doc, held, selector) {
  doc.addEventListener('click', e => {
    if (held() && e.target?.closest?.(selector)) { e.stopPropagation(); e.preventDefault(); }
  }, { capture: true });
}

// 手持ちが空のとき: 文と、ガチャへ進むボタン(goGacha が無ければ文だけ。2026-12-16 レビュー)
export function noCharacters(goGacha, audio) {
  const e = el('div', 'empty');
  e.append(el('p', null, 'キャラがいません'));
  if (goGacha) { const g = el('button', 'n-btn primary', 'ガチャへ'); g.onclick = () => { audio?.playSe('se-tap'); goGacha(); }; e.append(g); }
  return e;
}
