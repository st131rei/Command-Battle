import { $ } from '../dom.js';

async function openCredits() {
  const box = $('credits-text');
  box.textContent = '読み込み中…';
  try {
    const r = await fetch('assets/credits.txt', { cache: 'no-cache' });
    box.textContent = r.ok ? await r.text() : 'なし';
  } catch { box.textContent = 'なし'; }
}

export default {
  id: 'credits', title: '', tabbar: false, root: false,
  open(params, ctx) {
    openCredits();
  },
};
