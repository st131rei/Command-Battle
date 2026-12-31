// 景品の見た目(2026-12-31 ユーザー指示: ショップ・交換所で、もらえるものの見た目が分からない)
// lookView: 大きい見本(買う・交換する前の画面)。lookThumb: 交換所の行の小さい見本。openLook: 見本だけの画面
import { COSMETICS } from '../data/cosmetics.js';
import { CHARACTERS } from '../data/characters.js';
import { portrait } from './portrait.js';
import { openModal } from './modal.js';
import { el, amountEl } from './dom.js';

const MAT_FACES = ['nakata-ssr', 'ogata-ssr', 'sugai-ssr'];

export function lookView(c, { name = '' } = {}) {
  if (c.kind === 'costume') {
    const box = el('div', 'lk-costume');
    for (const [src, label] of [[c.img, 'いつも'], [c.rage, '逆鱗']]) {
      if (!src) continue;
      const fig = el('figure');
      const img = el('img');
      img.src = src;
      img.alt = '';
      fig.append(img);
      if (c.rage) fig.append(el('figcaption', null, label));
      box.append(fig);
    }
    return box;
  }
  if (c.kind === 'bg' || c.kind === 'mat') {
    const scene = el('div', `lk-scene ${c.kind}`);
    scene.style.background = c.css;
    if (c.kind === 'mat') {   // バトルの札が並んだ様子
      for (const side of ['b', 'a']) {
        const row = el('div', `lk-row ${side}`);
        row.append(...MAT_FACES.map(id => portrait({ ...CHARACTERS[id], charId: id }, 'face')));
        scene.append(row);
      }
    }
    return scene;
  }
  if (c.kind === 'title') {
    const plate = el('div', 'lk-plate');
    plate.append(el('b', null, name || '名前なし'), el('span', 'pf-title', c.text));
    return plate;
  }
  return el('div', 'sh-sample title', c.name);
}

// 交換所の品の小さい見本。見本が無い品(星片など)はアイコン
export function lookThumb(x) {
  const box = el('div', 'lk-thumb');
  if (x.kind === 'char' || x.kind === 'stone') box.append(portrait({ ...CHARACTERS[x.target], charId: x.target }, 'face'));
  else if (x.kind === 'cosmetic') {
    const c = COSMETICS[x.target];
    if (c.kind === 'costume') box.append(portrait({ ...CHARACTERS[c.charId], charId: c.charId }, 'face', { src: c.img, face: x.target }));
    else if (c.kind === 'title') { box.classList.add('title'); box.textContent = '称号'; }
    else box.style.background = c.css;
  } else {
    const icon = amountEl('span', null, { candy: '飴 1', stones: '星片 1', shards: '聖晶 1', drops: '深層の雫 1' }[x.kind] || '').querySelector('img');
    if (icon) box.append(icon);
  }
  return box;
}

// 見本だけの画面(交換所の行の見本を押したとき)
export function openLook(c, opts = {}) {
  openModal({ title: c.name, body: [lookView(c, opts)], actions: [{ label: '閉じる' }] });
}
