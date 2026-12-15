import { CHARACTERS } from '../data/characters.js';
import { SHARD_PER_STONE, crushable, crushMany, stonesOf } from '../game/awaken.js';
import { awakenStone } from './icons.js';
import { openModal, closeModals } from './modal.js';

// 覚醒石変換(2026-12-15 UI 段階②): キャラごとの覚醒石を札で並べ、チェックしたものをまとめて砕いて聖晶にする
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ORDER = id => (CHARACTERS[id].rank === 'SSR' ? 0 : 1);

export function openStones({ show, getSave, setSave, audio, onBack }) {
  let keep = true;              // 覚醒に必要な分を含めない
  const checked = new Set();    // チェックしたキャラ
  let first = true;

  function render() {
    const scroll = $('stones').querySelector('.st-grid')?.scrollTop || 0;
    const save = getSave();
    const ids = Object.keys(save.awakenStones || {}).filter(id => Object.hasOwn(CHARACTERS, id) && stonesOf(save, id) > 0)
      .sort((a, b) => ORDER(a) - ORDER(b) || CHARACTERS[a].name.localeCompare(CHARACTERS[b].name, 'ja') || a.localeCompare(b));
    if (first) { for (const id of ids) if (crushable(save, id, keep) > 0) checked.add(id); first = false; }
    for (const id of [...checked]) if (!ids.includes(id)) checked.delete(id);

    const head = el('div', 'st-head');
    const back = el('button', 'n-btn cs-back', 'もどる');
    back.onclick = () => { audio?.playSe('se-tap'); onBack(); };
    head.append(back, el('span', 'st-help', 'チェックした覚醒石をまとめて砕いて、聖晶にします(SR 1個=聖晶5・SSR 1個=聖晶20)'));

    const grid = el('div', 'st-grid n-frame');
    if (!ids.length) grid.append(el('p', 'empty', '覚醒石を持っていません。ガチャで同じキャラが出ると手に入ります'));
    for (const id of ids) {
      const c = CHARACTERS[id], have = stonesOf(save, id), n = crushable(save, id, keep);
      const card = el('label', `st-card ${c.rank.toLowerCase()}${n ? '' : ' none'}`);
      const box = el('input'); box.type = 'checkbox'; box.checked = checked.has(id) && n > 0; box.disabled = !n;
      box.onchange = () => { if (box.checked) checked.add(id); else checked.delete(id); audio?.playSe('se-tap'); render(); };
      const pic = el('span', 'st-pic');
      pic.append(awakenStone(id), el('b', 'st-n', `×${have}`));
      card.append(box, pic, el('span', 'st-name', `${c.rank} ${c.name}`), el('small', null, n ? `砕ける ${n}個 → 聖晶 ${n * SHARD_PER_STONE[c.rank]}` : '覚醒に使う分だけ'));
      grid.append(card);
    }

    const sel = ids.filter(id => checked.has(id) && crushable(save, id, keep) > 0);
    const gain = sel.reduce((a, id) => a + crushable(save, id, keep) * SHARD_PER_STONE[CHARACTERS[id].rank], 0);
    const count = sel.reduce((a, id) => a + crushable(save, id, keep), 0);
    const foot = el('div', 'st-foot');
    const all = el('label', 'st-opt');
    const allBox = el('input'); allBox.type = 'checkbox';
    const can = ids.filter(id => crushable(save, id, keep) > 0);
    allBox.checked = can.length > 0 && can.every(id => checked.has(id));
    allBox.onchange = () => { if (allBox.checked) can.forEach(id => checked.add(id)); else checked.clear(); render(); };
    all.append(allBox, el('span', null, '全てチェック'));
    const kp = el('label', 'st-opt');
    const kpBox = el('input'); kpBox.type = 'checkbox'; kpBox.checked = keep;
    kpBox.onchange = () => { keep = kpBox.checked; render(); };
    kp.append(kpBox, el('span', null, '覚醒に必要な分を含めない'));
    const go = el('button', 'n-btn primary st-go', 'まとめて変換');
    go.disabled = !count;
    go.onclick = () => {
      const p = el('p', null, `覚醒石 ${count}個を砕いて、聖晶 ${gain} にします。元には戻せません。よろしいですか？`);
      openModal({ title: 'まとめて変換', body: p, actions: [
        { label: '砕く', primary: true, onClick: () => {
          const next = crushMany(getSave(), [...checked], keep);
          if (next !== getSave()) { setSave(next); audio?.playSe('se-buff'); }
          render();
        } },
        { label: 'キャンセル' },
      ] });
    };
    foot.append(el('span', 'st-shards', `聖晶 ${save.shards || 0}${gain ? ` → ${(save.shards || 0) + gain}` : ''}`), all, kp, go);
    $('stones').replaceChildren(head, grid, foot);
    grid.scrollTop = scroll;
  }

  render();
  show('stones');
  // 別のタブで変わったら、古い数で出した確認は閉じる
  return { refresh: () => { closeModals(); render(); } };
}
