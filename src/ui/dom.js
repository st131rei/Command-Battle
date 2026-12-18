// 画面づくりの小さな道具(DOM を触る)。2026-12-16 各画面に同じものがあったのをまとめた
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
// 縦持ちで、ページ全体を90度回して横画面にしているか(style.css の「常に横画面」)。
// getBoundingClientRect は回したあとの画面の向きで返るので、位置を計算するときはこれを見て直す
export const turned = () => typeof matchMedia === 'function' && matchMedia('(orientation: portrait)').matches;
