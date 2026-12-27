import { rulebook } from '../rulebook.js';
import { $, el } from '../dom.js';
import { fadeTabs } from '../fade-tabs.js';

export default {
  id: 'rules', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const book = rulebook(), tabs = $('rb-tabs'), body = $('rb-body');
    const open = ch => {
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === ch.id);
      body.replaceChildren(...ch.blocks.flatMap(b => [el('div', 'gd-h', b.h), ...b.p.map(t => el('p', null, '・' + t))]));
      body.scrollTop = 0;
    };
    tabs.replaceChildren(...book.map(ch => {
      const b = el('button', null, ch.title); b.dataset.id = ch.id; b.onclick = () => open(ch); return b;
    }));
    open(book[0]);
    fadeTabs(tabs);
  },
};
