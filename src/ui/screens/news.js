import { NEWS as ALL_NEWS, NEWS_CATS, newsOf, unreadCount } from '../../game/news.js';
import { $ } from '../dom.js';
import { readText, writeText } from '../../game/prefs.js';
import { fadeTabs } from '../fade-tabs.js';

const NEWS_KEY = 'cb-news-seen';
const visibleNews = ctx => ALL_NEWS.filter(n => ctx.deepReady || !n.deep);

export function drawNewsBadge(ctx, firstRun = false) {
  const news = visibleNews(ctx);
  if (firstRun && news.length) writeText(ctx.storage, NEWS_KEY, news[0].id);
  const n = unreadCount(news, readText(ctx.storage, NEWS_KEY));
  for (const b of [$('news-badge'), $('menu-news-badge')]) { b.hidden = !n; b.textContent = String(n); }
}

export default {
  id: 'news', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const { storage, audio } = ctx;
    const NEWS = visibleNews(ctx);
    const unread = unreadCount(NEWS, readText(storage, NEWS_KEY));
    if (NEWS.length) writeText(storage, NEWS_KEY, NEWS[0].id);   // 覚えられなくても読める(お知らせが0件でも落ちない)
    drawNewsBadge(ctx);
    const tabs = $('news-tabs'), body = $('news-body'), cats = $('news-cats');
    const fresh = new Set(NEWS.slice(0, unread).map(n => n.id));
    const newMark = () => { const t = document.createElement('span'); t.className = 'nw-new'; t.textContent = 'new!!'; return t; };
    const tag = cat => { const t = document.createElement('span'); t.className = `nw-tag c-${cat}`; t.textContent = NEWS_CATS[cat]; return t; };
    const open = n => {
      for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === n.id);
      const h = document.createElement('div'); h.className = 'gd-h'; if (fresh.has(n.id)) h.append(newMark()); h.append(tag(n.cat), ` ${n.date.replace(/-/g, '/')}  ${n.title}`);
      body.replaceChildren(h, ...n.body.map(t => { const p = document.createElement('p'); p.textContent = '・' + t; return p; }));
      body.scrollTop = 0;
    };
    // 種類で絞る(すべて・新機能・開催情報・バグ修正・仕様変更)
    const pick = cat => {
      for (const b of cats.children) b.classList.toggle('on', b.dataset.cat === cat);
      const list = newsOf(NEWS, cat);
      tabs.replaceChildren(...list.map(n => {
        const b = document.createElement('button'); b.dataset.id = n.id; b.onclick = () => { audio.playSe('se-tap'); open(n); };
        // 1行目: new!!・種類・日付、2行目: 題(長ければ2行まで)
        const top = document.createElement('span'); top.className = 'nw-top';
        if (fresh.has(n.id)) { b.classList.add('new'); top.append(newMark()); }
        const date = document.createElement('small'); date.textContent = n.date.slice(5).replace('-', '/');
        top.append(tag(n.cat), date);
        const title = document.createElement('span'); title.className = 'nw-title'; title.textContent = n.title;
        b.append(top, title);
        return b;
      }));
      if (list.length) open(list[0]);
      else { const p = document.createElement('p'); p.className = 'nw-empty'; p.textContent = cat === 'event' ? '今、開催中のものはありません。' : 'この種類のお知らせはありません'; body.replaceChildren(p); }
    };
    cats.replaceChildren(...['all', ...Object.keys(NEWS_CATS)].map(cat => {
      const b = document.createElement('button'); b.dataset.cat = cat; b.textContent = cat === 'all' ? 'すべて' : NEWS_CATS[cat];
      if (newsOf(NEWS, cat).some(n => fresh.has(n.id))) b.classList.add('new');
      b.onclick = () => { audio.playSe('se-tap'); pick(cat); };
      return b;
    }));
    pick('all');
    fadeTabs(tabs);
  },
};
