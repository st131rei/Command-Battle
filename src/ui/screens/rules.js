import { rulebook } from '../rulebook.js';
import { $ } from '../dom.js';
import { fadeTabs } from '../fade-tabs.js';

export default {
  id: 'rules', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const book = rulebook(), tabs = $('rb-tabs'), body = $('rb-body');
    const open = ch => {
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === ch.id);
      body.replaceChildren(...ch.blocks.flatMap(b => {
        const h = document.createElement('div'); h.className = 'gd-h'; h.textContent = b.h;
        return [h, ...b.p.map(t => { const p = document.createElement('p'); p.textContent = '・' + t; return p; })];
      }));
      body.scrollTop = 0;
    };
    tabs.replaceChildren(...book.map(ch => {
      const b = document.createElement('button'); b.textContent = ch.title; b.dataset.id = ch.id; b.onclick = () => open(ch); return b;
    }));
    open(book[0]);
    fadeTabs(tabs);
  },
};
