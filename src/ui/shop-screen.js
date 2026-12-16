import { COSMETICS, COSMETIC_KINDS, COSMETIC_KIND_NAMES } from '../data/cosmetics.js';
import { shopItems, owns, buyCosmetic, equipCosmetic, equipped, EQUIP_KINDS } from '../game/shop.js';
import { openModal, closeModals } from './modal.js';
import { $, el } from './dom.js';

// ショップ(2026-12-16): 飴で見た目(称号・背景・プレイマット…)を買う・使う。勝敗に影響しない
// extraTabs: [{ id, name, render(box) }] 飴の売り場のほかに足すタブ(イベントの交換所など)
export function openShop({ show, getSave, setSave, audio, setBack = () => {}, onBack, tab = null, extraTabs = [] }) {
  const kinds = COSMETIC_KINDS.filter(k => EQUIP_KINDS.includes(k) && shopItems(k).length);
  const tabs = [...kinds.map(k => ({ id: k, name: COSMETIC_KIND_NAMES[k] })), ...extraTabs];
  let cur = tabs.some(t => t.id === tab) ? tab : tabs[0].id;

  function sample(c) {
    const s = el('div', 'sh-sample' + (c.kind === 'title' ? ' title' : ''));
    if (c.kind === 'title') s.textContent = c.text;
    else s.style.background = c.css;
    return s;
  }

  function ask(id) {
    const save = getSave(), c = COSMETICS[id], have = owns(save, id), using = equipped(save, c.kind) === id;
    const body = [sample(c), el('p', 'sh-ask', have
      ? (using ? `「${c.name}」を使っています` : `「${c.name}」を使いますか？`)
      : save.candy >= c.price ? `「${c.name}」を 飴 ${c.price} で買いますか？(飴 ${save.candy} → ${save.candy - c.price})` : `飴が足りません(あと ${c.price - save.candy})`)];
    const act = (label, fn, primary = false) => ({ label, primary, onClick: () => { const next = fn(getSave()); if (next !== getSave()) setSave(next); render(); } });
    const actions = have
      ? [using ? act('外す', s => equipCosmetic(s, c.kind, '')) : act('使う', s => equipCosmetic(s, c.kind, id), true), { label: 'もどる' }]
      : save.candy >= c.price
        ? [act('買う', s => { const n = buyCosmetic(s, id); if (n !== s) audio?.playSe('se-buff'); return n; }, true),
          act('買って使う', s => { const n = buyCosmetic(s, id); if (n === s) return s; audio?.playSe('se-buff'); return equipCosmetic(n, c.kind, id); }), { label: 'キャンセル' }]
        : [{ label: 'もどる' }];
    openModal({ title: COSMETIC_KIND_NAMES[c.kind], body, actions });
  }

  function render() {
    const save = getSave();
    const side = el('div', 'sh-side');
    side.append(el('h2', null, 'ショップ'), el('div', 'sh-candy', `飴 ${save.candy}`));
    const list = el('div', 'sh-tabs');
    for (const t of tabs) {
      const b = el('button', 'n-btn' + (t.id === cur ? ' on' : ''), t.name);
      b.onclick = () => { audio?.playSe('se-tap'); cur = t.id; render(); };
      list.append(b);
    }
    side.append(list, el('p', 'sh-note', '見た目だけのアイテムです。強さは変わりません'));
    const box = el('div', 'sh-grid n-frame');
    const extra = extraTabs.find(t => t.id === cur);
    if (extra) { box.classList.add('sh-extra'); extra.render(box, render); }
    else {
      for (const id of shopItems(cur)) {
        const c = COSMETICS[id], have = owns(save, id), using = equipped(save, cur) === id;
        const card = el('button', 'sh-card' + (have ? ' have' : '') + (using ? ' using' : ''));
        card.append(sample(c), ...(c.kind === 'title' ? [] : [el('b', 'sh-name', c.name)]),   // 称号は見本が名前
          el('small', 'sh-price' + (!have && save.candy < c.price ? ' short' : ''), using ? '使用中' : have ? '持っている' : `飴 ${c.price}`));
        card.onclick = () => { audio?.playSe('se-tap'); ask(id); };
        box.append(card);
      }
    }
    $('shop').replaceChildren(side, box);
  }

  show('shop');
  setBack(() => { audio?.playSe('se-tap'); onBack(); });
  render();
  return { refresh: () => { closeModals(); render(); } };
}
