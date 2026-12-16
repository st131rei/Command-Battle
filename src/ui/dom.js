// 画面づくりの小さな道具(DOM を触る)。2026-12-16 各画面に同じものがあったのをまとめた
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
