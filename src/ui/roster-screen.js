import { CHARACTERS } from '../data/characters.js';
import { ownedIds } from '../game/save.js';
import { STAT_KEYS, GROWTH, levelOf, pointsLeft, statsOf, feedCandy, candyToMax, assign, resetPoints } from '../game/growth.js';
import { portrait } from './portrait.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const LABEL = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };

// SSR → SR、同じランクは名前順
const sorted = save => ownedIds(save).sort((a, b) =>
  (CHARACTERS[b].rank === 'SSR') - (CHARACTERS[a].rank === 'SSR') || CHARACTERS[a].name.localeCompare(CHARACTERS[b].name, 'ja'));

// 押している間くり返す(最初は 400ms 待ち、だんだん速く)。click は使わない
function holdRepeat(btn, fn) {
  let t = null;
  const stop = () => { clearTimeout(t); t = null; };
  btn.addEventListener('pointerdown', e => {
    if (btn.disabled) return;
    e.preventDefault();
    stop();
    fn();
    let n = 0;
    const loop = () => { n++; fn(); t = setTimeout(loop, Math.max(30, 180 - n * 15)); };
    t = setTimeout(loop, 400);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, stop);
  btn.addEventListener('contextmenu', e => e.preventDefault());
}

const unitOf = id => ({ ...CHARACTERS[id], charId: id });

export function openRoster({ show, getSave, setSave, audio }) {
  let current = sorted(getSave())[0] || null;
  let qty = 1;   // 飴を使う数(キャラを変えたら 1 に戻す)
  const change = next => { if (next !== getSave()) { setSave(next); audio?.playSe('se-tap'); } render(); };

  function renderList(save) {
    $('roster-candy').textContent = save.candy;
    $('roster-items').replaceChildren(...sorted(save).map(id => {
      const c = CHARACTERS[id], own = save.roster[id];
      const b = el('button', 'roster-item' + (id === current ? ' on' : ''));
      const left = el('span', 'ri-name');
      left.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank), el('span', null, c.name));
      b.append(portrait(unitOf(id), 'face'), left, el('span', 'sub', `Lv${levelOf(own.exp).level}${own.awaken ? ` 覚醒${own.awaken}` : ''}`));
      b.onclick = () => { if (current !== id) qty = 1; current = id; render(); };
      return b;
    }));
  }

  function renderDetail(save) {
    const box = $('roster-detail');
    if (!current || !save.roster[current]) { box.replaceChildren(el('p', 'empty', 'まだキャラがいません。ガチャで仲間を集めましょう')); return; }
    const c = CHARACTERS[current], own = save.roster[current];
    const lv = levelOf(own.exp), left = pointsLeft(own), st = statsOf(current, own);
    const h = el('h2');
    h.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank + ' '), document.createTextNode(c.name));
    const line = el('div', 'rd-line');
    line.append(
      el('span', null, `Lv ${lv.level}${lv.need ? `(${lv.into}/${lv.need})` : '(最大)'}`),
      el('span', null, `覚醒 ${own.awaken}`),
      el('span', null, `残りポイント ${left}`),
    );
    const bar = el('div', 'rd-bar'), fill = el('i');
    fill.style.width = lv.need ? `${(100 * lv.into) / lv.need}%` : '100%';
    bar.append(fill);
    const stats = el('div', 'rd-stats');
    for (const k of STAT_KEYS) {
      const row = el('div', 'rd-stat');
      const minus = el('button', null, '−'), plus = el('button', null, '+');
      minus.disabled = !(own.points?.[k] > 0);
      plus.disabled = assign(save, current, k, 1) === save;   // 残りポイントが無い・上限
      minus.onclick = () => change(assign(getSave(), current, k, -1));
      plus.onclick = () => change(assign(getSave(), current, k, 1));
      row.append(el('span', null, LABEL[k]), minus, el('b', null, st[k]), plus);
      stats.append(row);
    }
    const acts = el('div', 'rd-actions');
    const reset = el('button', null, '振り直し');
    reset.disabled = STAT_KEYS.every(k => !own.points?.[k]);
    reset.onclick = () => change(resetPoints(getSave(), current));
    acts.append(reset);
    const main = el('div', 'rd-main');
    main.append(h, line, bar, candyBox(save, own), stats, acts);
    const pic = el('div', 'rd-pic');
    pic.append(portrait(unitOf(current), 'bust'));
    box.replaceChildren(pic, main);
  }

  // 飴: 使う数を −/+(長押しで連続)・最大で選び、「あげる」で決定。決める前に上がり先を出す
  function candyBox(save, own) {
    const max = Math.min(save.candy, candyToMax(own));
    qty = Math.max(max ? 1 : 0, Math.min(qty, max));
    const wrap = el('div', 'rd-candy');
    const minus = el('button', 'qb', '−'), plus = el('button', 'qb', '+'), all = el('button', 'qb wide', '最大');
    const num = el('b', 'qn'), preview = el('span', 'qp'), give = el('button', 'primary give', 'あげる');
    const update = () => {
      num.textContent = `${qty}個`;
      const now = levelOf(own.exp), after = levelOf(own.exp + qty * GROWTH.expPerCandy);
      preview.textContent = max === 0
        ? (now.need ? '飴がありません(ガチャで手に入る)' : 'Lv50(最大)です')
        : `Lv${now.level} → Lv${after.level}${after.need ? `(あと ${after.need - after.into} で Lv${after.level + 1})` : '(最大)'}`;
      minus.disabled = qty <= 1;
      plus.disabled = all.disabled = qty >= max;
      give.disabled = qty <= 0;
    };
    holdRepeat(minus, () => { if (qty > 1) { qty--; update(); } });
    holdRepeat(plus, () => { if (qty < max) { qty++; update(); } });
    all.onclick = () => { qty = max; update(); };
    give.onclick = () => {
      const next = feedCandy(getSave(), current, qty);
      if (next === getSave()) return;
      setSave(next);
      audio?.playSe('se-buff');
      qty = 1;
      render();
    };
    const row = el('div', 'qrow');
    row.append(el('span', 'qlabel', `飴 ${save.candy}個`), minus, num, plus, all);
    const row2 = el('div', 'qrow');
    row2.append(preview, give);
    wrap.append(row, row2);
    update();
    return wrap;
  }

  function render() {
    const save = getSave();
    if (current && !save.roster[current]) current = sorted(save)[0] || null;
    renderList(save);
    renderDetail(save);
  }

  render();
  show('roster');
  return { refresh: render };
}
