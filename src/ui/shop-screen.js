import { COSMETICS, COSMETIC_KINDS, COSMETIC_KIND_NAMES } from '../data/cosmetics.js';
import { shopItems, shelfItems, owns, buyCosmetic, equipCosmetic, equipped, equipCostume, cosmeticsOf, COSTUME_KIND } from '../game/shop.js';
import { CHARACTERS, displayName } from '../data/characters.js';
import { openModal, closeModals } from './modal.js';
import { $, el, amountEl } from './dom.js';
import { lookView } from './look-preview.js';

// ショップ(2026-12-16): 飴で見た目(称号・背景・プレイマット…)を買う・使う。勝敗に影響しない
// extraTabs: [{ id, name, render(box) }] 飴の売り場のほかに足すタブ(イベントの交換所など)
export function openShop({ getSave, setSave, audio, tab = null, extraTabs = [] }) {
  const kinds = COSMETIC_KINDS.filter(k => shelfItems(getSave(), k).length);
  const tabs = [...kinds.map(k => ({ id: k, name: COSMETIC_KIND_NAMES[k] })), ...extraTabs];
  let cur = tabs.some(t => t.id === tab) ? tab : tabs[0].id;

  function sample(c) {
    const s = el('div', 'sh-sample' + (c.kind === 'title' || c.kind === 'voice' ? ' title' : ''));
    if (c.kind === 'title') s.textContent = c.text;
    else if (c.kind === 'voice') s.textContent = `${CHARACTERS[`${c.friend}-sr`]?.name ?? ''} のセリフ +5`;
    else if (c.kind === COSTUME_KIND) { s.style.backgroundImage = `url("${c.img}")`; s.style.backgroundPosition = '50% 15%'; }
    else s.style.background = c.css;
    return s;
  }
  // 使っているか(ボイスは持っていれば常に使う。コスチュームはそのキャラに)
  const inUse = (save, id) => { const c = COSMETICS[id]; return c.kind === 'voice' ? owns(save, id) : c.kind === COSTUME_KIND ? cosmeticsOf(save).equip.costume?.[c.charId] === id : equipped(save, c.kind) === id; };
  const use = (s, id, on) => { const c = COSMETICS[id]; return c.kind === COSTUME_KIND ? equipCostume(s, c.charId, on ? id : '') : equipCosmetic(s, c.kind, on ? id : ''); };

  function ask(id) {
    const save = getSave(), c = COSMETICS[id], have = owns(save, id), using = inUse(save, id);
    const title = c.kind === COSTUME_KIND ? `${displayName(CHARACTERS[c.charId])}　${c.name}` : COSMETIC_KIND_NAMES[c.kind];
    const preview = lookView(c, { name: save.profile?.name });   // 使ったときの見た目(2026-12-31)
    const body = [preview, amountEl('p', 'sh-ask', have
      ? (c.kind === 'voice' ? `「${c.name}」を持っています` : using ? `「${c.name}」を使っています` : `「${c.name}」を使いますか？`)
      : save.candy >= c.price ? `「${c.name}」を 飴 ${c.price} で買いますか？ 飴 ${save.candy} → 飴 ${save.candy - c.price}` : `飴があと ${(c.price - save.candy).toLocaleString('ja-JP')} 足りません`)];
    const act = (label, fn, primary = false) => ({ label, primary, onClick: () => { const next = fn(getSave()); if (next !== getSave() && !setSave(next).ok) return false; render(); } });
    const actions = have
      ? (c.kind === 'voice' ? [{ label: 'もどる' }] : [using ? act('外す', s => use(s, id, false)) : act('使う', s => use(s, id, true), true), { label: 'もどる' }])
      : save.candy >= c.price
        ? [act('買う', s => { const n = buyCosmetic(s, id); if (n !== s) audio?.playSe('se-buff'); return n; }, true),
          ...(c.kind === 'voice' ? [] : [act('買って使う', s => { const n = buyCosmetic(s, id); if (n === s) return s; audio?.playSe('se-buff'); return use(n, id, true); })]), { label: 'キャンセル' }]
        : [{ label: 'もどる' }];
    openModal({ title, body, actions });
  }

  function render() {
    const save = getSave();
    const side = el('div', 'sh-side');
    side.append(amountEl('div', 'sh-candy', `飴 ${save.candy}`));
    const list = el('div', 'sh-tabs');
    for (const t of tabs) {
      const b = el('button', 'n-btn' + (t.id === cur ? ' on' : ''), t.name);
      b.onclick = () => { audio?.playSe('se-tap'); cur = t.id; render(); };
      list.append(b);
    }
    side.append(list);
    const box = el('div', 'sh-grid n-frame');
    const extra = extraTabs.find(t => t.id === cur);
    if (extra) { box.classList.add('sh-extra'); extra.render(box, render); }
    else {
      for (const id of shelfItems(save, cur)) {
        const c = COSMETICS[id], have = owns(save, id), using = inUse(save, id);
        const card = el('button', 'sh-card' + (have ? ' have' : '') + (using ? ' using' : ''));
        card.append(sample(c));
        if (c.kind !== 'title') {
          const name = el('b', 'sh-name', c.name);
          if (c.kind === COSTUME_KIND) name.prepend(el('small', 'sh-character', displayName(CHARACTERS[c.charId])), ' ');
          card.append(name);
        }
        card.append(
          amountEl('small', 'sh-price' + (!have && save.candy < c.price ? ' short' : ''), using ? '使用中' : have ? '持っている' : `飴 ${c.price}`));
        card.onclick = () => { audio?.playSe('se-tap'); ask(id); };
        box.append(card);
      }
    }
    $('shop').replaceChildren(side, box);
    // 狭い画面ではタブの列がスクロールする。選んでいるタブ(交換所から開いたときなど)が隠れないように
    const on = list.querySelector('.on');
    if (on) {
      const r = on.getBoundingClientRect(), lr = list.getBoundingClientRect();
      if (r.bottom > lr.bottom) list.scrollTop += r.bottom - lr.bottom;
    }
  }

  render();
  return { refresh: () => { closeModals(); render(); } };
}
