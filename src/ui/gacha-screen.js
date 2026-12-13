import { CHARACTERS } from '../data/characters.js';
import { pull } from '../game/gacha.js';
import { PULL_COST, ownedIds } from '../game/save.js';
import { portrait } from './portrait.js';
import { onLongPress, showCharDetail } from './char-detail.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function card(r, i) {
  if (r.kind === 'candy') {
    const c = el('div', 'gacha-card candy');
    c.append(el('div', 'rk', '飴'), el('div', 'nm', `×${r.count}`));
    c.style.animationDelay = `${i * 80}ms`;
    return c;
  }
  const ch = CHARACTERS[r.charId];
  const c = el('div', `gacha-card ${ch.rank.toLowerCase()} ${r.kind}`);
  const tag = r.kind === 'new' ? 'NEW' : r.kind === 'awaken' ? `覚醒 ${r.awaken}` : `経験値 +${r.exp}`;
  const info = el('div', 'gc-info');
  info.append(el('div', 'rk', ch.rank), el('div', 'nm', ch.name), el('div', 'tag', tag));
  c.append(portrait({ ...ch, charId: r.charId }, 'bust'), info);
  onLongPress(c, () => showCharDetail(r.charId, cardSave?.()?.roster[r.charId]));
  c.style.animationDelay = `${i * 80}ms`;
  return c;
}

// ガチャ画面。getSave / setSave でセーブを読み書きする
let cardSave = null;   // 札の長押しで、育成後のステータスを出すため
export function openGacha({ show, getSave, setSave, audio }) {
  cardSave = getSave;
  const render = () => {
    const s = getSave();
    $('gacha-stones').textContent = s.stones;
    $('gacha-owned').textContent = ownedIds(s).length;
    $('gacha-candy').textContent = s.candy;
    $('gacha-1').disabled = s.stones < PULL_COST;
    $('gacha-10').disabled = s.stones < PULL_COST * 10;
  };
  const go = times => {
    const r = pull(getSave(), times, Math.random);
    if (!r.results) return;
    setSave(r.save);
    const box = $('gacha-results');
    box.replaceChildren(...r.results.map(card));
    const best = r.results.some(x => x.kind !== 'candy' && CHARACTERS[x.charId].rank === 'SSR') ? 'se-cutin' : 'se-tap';
    audio?.playSe(best);
    render();
  };
  $('gacha-1').onclick = () => go(1);
  $('gacha-10').onclick = () => go(10);
  $('gacha-results').replaceChildren();
  render();
  show('gacha');
}
