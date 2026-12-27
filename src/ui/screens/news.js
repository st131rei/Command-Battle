import { NEWS, NEWS_CATS, newsOf, unreadCount } from '../../game/news.js';
import { $, el } from '../dom.js';
import { readText, writeText } from '../../game/prefs.js';
import { fadeTabs } from '../fade-tabs.js';

const NEWS_KEY = 'cb-news-seen';

export function drawNewsBadge(ctx, firstRun = false) {
  if (firstRun && NEWS.length) writeText(ctx.storage, NEWS_KEY, NEWS[0].id);
  const n = unreadCount(NEWS, readText(ctx.storage, NEWS_KEY));
  for (const b of [$('news-badge'), $('menu-news-badge')]) { b.hidden = !n; b.textContent = String(n); }
}

export default {
  id: 'news', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const { storage, audio } = ctx;
    const unread = unreadCount(NEWS, readText(storage, NEWS_KEY));
    if (NEWS.length) writeText(storage, NEWS_KEY, NEWS[0].id);   // 覚えられなくても読める(お知らせが0件でも落ちない)
    drawNewsBadge(ctx);
    const tabs = $('news-tabs'), body = $('news-body'), cats = $('news-cats');
    const fresh = new Set(NEWS.slice(0, unread).map(n => n.id));
    const newMark = () => el('span', 'nw-new', 'new!!');
    const tag = cat => el('span', `nw-tag c-${cat}`, NEWS_CATS[cat]);
    const open = n => {
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === n.id);
      const h = el('div', 'gd-h'); if (fresh.has(n.id)) h.append(newMark()); h.append(tag(n.cat), ` ${n.date.replace(/-/g, '/')}  ${n.title}`);
      body.replaceChildren(h, ...n.body.map(t => el('p', null, '・' + t)));
      body.scrollTop = 0;
    };
    // 種類で絞る(すべて・新機能・開催情報・バグ修正・仕様変更)
    const pick = cat => {
      for (const b of cats.children) b.classList.toggle('on', b.dataset.cat === cat);
      const list = newsOf(NEWS, cat);
      tabs.replaceChildren(...list.map(n => {
        const b = el('button'); b.dataset.id = n.id; b.onclick = () => { audio.playSe('se-tap'); open(n); };
        // 1行目: new!!・種類・日付、2行目: 題(長ければ2行まで)
        const top = el('span', 'nw-top');
        if (fresh.has(n.id)) { b.classList.add('new'); top.append(newMark()); }
        const date = el('small', null, n.date.slice(5).replace('-', '/'));
        top.append(tag(n.cat), date);
        const title = el('span', 'nw-title', n.title);
        b.append(top, title);
        return b;
      }));
      if (list.length) open(list[0]);
      else body.replaceChildren(el('p', 'nw-empty', cat === 'event' ? '今、開催中のものはありません。' : 'この種類のお知らせはありません'));
    };
    cats.replaceChildren(...['all', ...Object.keys(NEWS_CATS)].map(cat => {
      const b = el('button', null, cat === 'all' ? 'すべて' : NEWS_CATS[cat]); b.dataset.cat = cat;
      if (newsOf(NEWS, cat).some(n => fresh.has(n.id))) b.classList.add('new');
      b.onclick = () => { audio.playSe('se-tap'); pick(cat); };
      return b;
    }));
    pick('all');
    fadeTabs(tabs);
  },
};
