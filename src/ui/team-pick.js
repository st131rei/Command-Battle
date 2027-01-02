// つながった後にチームを選ぶ画面(フレンド対戦。2027-01-02)。大会のキャラ選びと同じ形
// 上に3つの枠、下に選べるキャラ。長押しで詳しい画面。決定の後は「相手が選んでいます…」
import { CHARACTERS, displayName } from '../data/characters.js';
import { portrait, unitOf } from './portrait.js';
import { managerSlot, onLongPress, showCharDetail } from './char-detail.js';
import { el, rankTag } from './dom.js';

// 並べる順: SSR → SR、同じ名前どうしを並べる
export const pickOrder = ids => [...ids].sort((x, y) => {
  const a = CHARACTERS[x], b = CHARACTERS[y];
  return (a.rank === b.rank ? 0 : a.rank === 'SSR' ? -1 : 1) || a.name.localeCompare(b.name, 'ja') || x.localeCompare(y);
});

// 1体を足す・外す(3体まで)
export function togglePick(chosen, id) {
  if (chosen.includes(id)) return chosen.filter(x => x !== id);
  return chosen.length >= 3 ? chosen : [...chosen, id];
}

// root に描く。
//   title: 見出し、chars: 選べる charId、ownOf(id): 長押しで見せる育ち(null なら元のステータス)
//   initial: 最初に入れておく3体、check(ids): 決められない理由(null / '' なら決められる)
//   onDecide(ids, manager)、onBack(): やめる
// 戻り値: { close() }
export function mountTeamPick(root, { title, chars, teachers = [], manager = null, ownOf = () => null, initial = [], check = () => null, onDecide, onBack, audio }) {
  let chosen = initial.filter(id => chars.includes(id)).slice(0, 3);
  let decided = false, closed = false;
  const order = pickOrder(chars);
  const tap = () => audio?.playSe?.('se-tap');
  const detail = id => showCharDetail(id, ownOf(id));

  function draw() {
    if (closed) return;
    root.replaceChildren();
    if (decided) {
      const box = el('div', 'tp-wait n-frame');
      const back = el('button', 'n-btn', 'やめる');
      back.onclick = () => { tap(); onBack?.(); };
      box.append(el('h2', null, title), el('p', 'note', '相手が選んでいます…'), back);
      root.append(box);
      return;
    }
    const full = chosen.length === 3;
    const problem = full ? check(chosen) || '' : '';
    const head = el('div', 'tr-pick-head');
    const back = el('button', 'n-btn', 'やめる');
    back.onclick = () => { tap(); onBack?.(); };
    const info = el('div', 'tr-pick-info');
    info.append(el('b', null, title), el('span', 'note', problem || '3体選んで「決定」を押してください'));
    const slots = el('div', 'tr-slots');
    for (let i = 0; i < 3; i++) {
      const id = chosen[i];
      const s = el('button', 'tr-slot' + (id ? ' filled' : ''));
      if (id) {
        const nm = el('span', 'pi-name');
        nm.append(rankTag(CHARACTERS[id].rank), el('b', null, displayName(CHARACTERS[id])));
        s.append(portrait(unitOf(id), 'face'), nm);
        s.onclick = () => { tap(); chosen = togglePick(chosen, id); draw(); };
        onLongPress(s, () => detail(id));
      } else s.textContent = '空き';
      slots.append(s);
    }
    const ok = el('button', 'n-btn primary', '決定');
    ok.disabled = !full || !!problem;
    ok.onclick = () => {
      if (!full || check(chosen)) return;
      tap();
      decided = true;
      draw();
      onDecide?.([...chosen], manager);
    };
    if (teachers.length) info.append(managerSlot(teachers, manager, id => { manager = id; draw(); }));
    head.append(back, info, slots, ok);
    const pool = el('div', 'tr-pool');
    for (const id of order) {
      const c = CHARACTERS[id];
      const b = el('button', 'pool-item tr-char' + (chosen.includes(id) ? ' in' : ''));
      const nm = el('span', 'pi-name');
      const top = el('span', 'pi-top');
      top.append(rankTag(c.rank), el('b', null, c.name), ...(c.variant ? [el('small', 'tr-var', c.variant)] : []));
      nm.append(top);
      b.append(portrait(unitOf(id), 'face'), nm);
      b.onclick = () => { tap(); chosen = togglePick(chosen, id); draw(); };
      onLongPress(b, () => detail(id));
      pool.append(b);
    }
    root.append(head, pool);
  }
  draw();
  return { close() { closed = true; root.replaceChildren(); } };
}
