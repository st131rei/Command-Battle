import { CHARACTERS } from '../../data/characters.js';
import { cosmeticsOf } from '../../game/shop.js';
import { COSMETICS } from '../../data/cosmetics.js';
import { awakenStone } from '../icons.js';
import { $, coin } from '../dom.js';
import { ssrChoices, useSsrTicket } from '../../game/tickets.js';
import { openModal, toast } from '../modal.js';
import { portrait } from '../portrait.js';

// SSR確定交換チケット: 恒常の SSR から1人を選ぶ(2026-12-25)
function pickSsr(ctx, reopen) {
  const body = document.createElement('div');
  body.className = 'ssr-pick';
  const m = openModal({ title: 'SSR確定交換チケット', body, actions: [{ label: 'やめる' }] });
  for (const id of ssrChoices()) {
    const c = CHARACTERS[id], b = document.createElement('button');
    b.className = 'ssr-pick-btn';
    b.append(portrait({ ...c, charId: id }), Object.assign(document.createElement('span'), { textContent: c.name }));
    b.onclick = () => {
      if (!ctx.canEdit()) return;
      const r = useSsrTicket(ctx.getSave(), id);
      if (!r || !ctx.setSave(r.save, true).ok) return;
      m.close();
      toast(r.stone ? `${c.name}の覚醒石を1個受け取りました` : `${c.name}を受け取りました`);
      reopen();
    };
    body.append(b);
  }
}

export default {
  id: 'items', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const save = ctx.getSave();
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const item = (cls, name, n, note) => { const d = mk('div', 'it-item ' + cls); d.append(mk('span', 'it-name', name), ['stone', 'candy'].includes(cls) ? coin(name, n) : mk('b', null, n.toLocaleString('ja-JP')), mk('small', null, note)); return d; };
    const stones = save.awakenStones || {};
    // チケット(2026-12-25)。持っているときだけ出す。SSR券は押すと選ぶ画面
    const tickets = (sv, cx, reopen) => {
      const t = sv.tickets || {}, out = [];
      if (t.someday > 0) out.push(item('ticket', 'いつかのチケット', t.someday, 'いつか使えるチケット'));
      if (t.ssr > 0) {
        const d = item('ticket', 'SSR確定交換チケット', t.ssr, '恒常のSSRから1人を選べる');
        d.classList.add('tap');
        d.onclick = () => pickSsr(cx, reopen);
        out.push(d);
      }
      return out;
    };
    $('it-main').replaceChildren(
      item('stone', '星片', save.stones, 'ガチャ'),
      item('candy', '飴', save.candy, 'Lv強化'),
      item('shard', '聖晶', save.shards || 0, '覚醒石と交換'),
      item('awk', '覚醒石(合計)', Object.values(stones).reduce((a, n) => a + n, 0), '覚醒・聖晶への変換'),
      item('look', '見た目', cosmeticsOf(save).owned.filter(id => Object.hasOwn(COSMETICS, id)).length, '称号・背景・プレイマット'),
      ...tickets(save, ctx, () => this.open(params, ctx)));
    const ids = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden && (stones[id] || save.roster[id]))
      .sort((a, b) => (stones[b] || 0) - (stones[a] || 0) || CHARACTERS[a].name.localeCompare(CHARACTERS[b].name, 'ja'));
    $('it-list').replaceChildren(...(ids.length ? ids.map(id => {
      const c = CHARACTERS[id], row = mk('div', 'it-row' + (stones[id] ? '' : ' none'));
      row.append(awakenStone(id), mk('span', 'rk ' + c.rank.toLowerCase(), c.rank), mk('span', 'it-nm', c.name), mk('b', null, `${stones[id] || 0}個`));
      return row;
    }) : [mk('p', 'empty', '覚醒石がありません')]));
  },
};
