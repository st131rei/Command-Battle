import { CHARACTERS } from '../../data/characters.js';
import { cosmeticsOf } from '../../game/shop.js';
import { COSMETICS } from '../../data/cosmetics.js';
import { awakenStone } from '../icons.js';
import { $, coin } from '../dom.js';

export default {
  id: 'items', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const save = ctx.getSave();
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const item = (cls, name, n, note) => { const d = mk('div', 'it-item ' + cls); d.append(mk('span', 'it-name', name), ['stone', 'candy'].includes(cls) ? coin(name, n) : mk('b', null, n.toLocaleString('ja-JP')), mk('small', null, note)); return d; };
    const stones = save.awakenStones || {};
    $('it-main').replaceChildren(
      item('stone', '星片', save.stones, 'ガチャ'),
      item('candy', '飴', save.candy, 'Lv強化'),
      item('shard', '聖晶', save.shards || 0, '覚醒石と交換'),
      item('awk', '覚醒石(合計)', Object.values(stones).reduce((a, n) => a + n, 0), '覚醒・聖晶への変換'),
      item('look', '見た目', cosmeticsOf(save).owned.filter(id => Object.hasOwn(COSMETICS, id)).length, '称号・背景・プレイマット'));
    const ids = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden && (stones[id] || save.roster[id]))
      .sort((a, b) => (stones[b] || 0) - (stones[a] || 0) || CHARACTERS[a].name.localeCompare(CHARACTERS[b].name, 'ja'));
    $('it-list').replaceChildren(...(ids.length ? ids.map(id => {
      const c = CHARACTERS[id], row = mk('div', 'it-row' + (stones[id] ? '' : ' none'));
      row.append(awakenStone(id), mk('span', 'rk ' + c.rank.toLowerCase(), c.rank), mk('span', 'it-nm', c.name), mk('b', null, `${stones[id] || 0}個`));
      return row;
    }) : [mk('p', 'empty', '覚醒石がありません')]));
  },
};
