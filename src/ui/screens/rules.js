import { rulebook } from '../rulebook.js';
import { $, el } from '../dom.js';
import { fadeTabs, tabBook } from '../fade-tabs.js';

export default {
  id: 'rules', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const book = rulebook(), tabs = $('rb-tabs'), body = $('rb-body');
    tabBook(tabs, body, book, {
      label: (b, ch) => { b.textContent = ch.title; },
      draw: ch => ch.blocks.flatMap(b => [el('div', 'gd-h', b.h), ...b.p.map(t => el('p', null, '・' + t))]),
    });
    fadeTabs(tabs);
  },
};
