import { el } from './dom.js';

// タブの列に続きがあるときだけ、下の端をぼかす(一番下まで来たら外す)
export function fadeTabs(box) {
  const f = () => box.classList.toggle('more', box.scrollHeight - box.scrollTop - box.clientHeight > 2);
  box.onscroll = f; f();
}

// 左にタブ、右に本文の本(お知らせ・ルールブック)。items は id を持つ物の並び。
// label(b, item) でボタンの中身を作り、draw(item) で本文の要素の並びを返す。押したときは tap() も呼ぶ。
// 最初の1つを開き、items が空なら false を返す
export function tabBook(tabs, body, items, { label, draw, tap }) {
  const open = item => {
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === item.id);
    body.replaceChildren(...draw(item));
    body.scrollTop = 0;
  };
  tabs.replaceChildren(...items.map(item => {
    const b = el('button'); b.dataset.id = item.id;
    b.onclick = () => { tap?.(); open(item); };
    label(b, item);
    return b;
  }));
  if (!items.length) return false;
  open(items[0]);
  return true;
}
