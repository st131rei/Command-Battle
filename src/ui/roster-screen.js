import { CHARACTERS } from '../data/characters.js';
import { ownedIds } from '../game/save.js';
import { STAT_KEYS, levelOf, pointsLeft, statsOf, train, feedCandy, assign, resetPoints } from '../game/growth.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const LABEL = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };

// SSR → SR、同じランクは名前順
const sorted = save => ownedIds(save).sort((a, b) =>
  (CHARACTERS[b].rank === 'SSR') - (CHARACTERS[a].rank === 'SSR') || CHARACTERS[a].name.localeCompare(CHARACTERS[b].name, 'ja'));

export function openRoster({ show, getSave, setSave, audio, onBack }) {
  let current = sorted(getSave())[0] || null;
  const change = next => { if (next !== getSave()) { setSave(next); audio?.playSe('se-tap'); } render(); };

  function renderList(save) {
    $('roster-candy').textContent = save.candy;
    $('roster-items').replaceChildren(...sorted(save).map(id => {
      const c = CHARACTERS[id], own = save.roster[id];
      const b = el('button', 'roster-item' + (id === current ? ' on' : ''));
      const left = el('span');
      left.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank), el('span', null, c.name));
      b.append(left, el('span', 'sub', `Lv${levelOf(own.exp).level}${own.awaken ? ` 覚醒${own.awaken}` : ''} ♥${own.affection}`));
      b.onclick = () => { current = id; render(); };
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
      el('span', null, `愛情度 ${own.affection}`),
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
    const tr = el('button', 'primary', '訓練(経験値 +100・愛情度 −3)');
    tr.onclick = () => change(train(getSave(), current));
    const candy = el('button', null, `飴をあげる(残り ${save.candy})`);
    candy.disabled = save.candy <= 0 || own.affection >= 100;
    candy.onclick = () => change(feedCandy(getSave(), current));
    const reset = el('button', null, '振り直し');
    reset.disabled = STAT_KEYS.every(k => !own.points?.[k]);
    reset.onclick = () => change(resetPoints(getSave(), current));
    acts.append(tr, candy, reset);
    box.replaceChildren(h, line, bar, stats, acts);
  }

  function render() {
    const save = getSave();
    if (current && !save.roster[current]) current = sorted(save)[0] || null;
    renderList(save);
    renderDetail(save);
  }

  $('roster-back').onclick = onBack;
  render();
  show('roster');
  return { refresh: render };
}
