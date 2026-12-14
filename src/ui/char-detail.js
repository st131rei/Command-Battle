import { CHARACTERS, FRIENDSHIPS } from '../data/characters.js';
import { levelOf, statsOf, STAT_KEYS, maxStatsOf, GROWTH } from '../game/growth.js';
import { describeSkill, traitInfo, synergyText } from './describe.js';
import { powerOfStats } from '../game/power.js';
import { portrait } from './portrait.js';

// ガチャ・キャラ・編成の画面で使うキャラ詳細(長押しで開く)。バトル中の詳細とは別(こちらは px で組む)
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const LABEL = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };
export const LONG_PRESS_MS = 450;

// 長押しで onLong。長押しのあとに来る click は止める(選択などが動かないように)
// 指が少し動いた・画面がスクロールしたら長押しにしない(スクロールのつもりで詳細が出ないように)
export const MOVE_TOLERANCE = 10;
export function onLongPress(node, onLong) {
  let t = null, long = false, x0 = 0, y0 = 0;
  const clear = () => { clearTimeout(t); t = null; window.removeEventListener('scroll', clear, true); };
  node.addEventListener('pointerdown', e => {
    long = false; clear();
    x0 = e.clientX; y0 = e.clientY;
    window.addEventListener('scroll', clear, true);   // どこかがスクロールしたら取り消す
    t = setTimeout(() => { clear(); long = true; onLong(); }, LONG_PRESS_MS);
  });
  node.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > MOVE_TOLERANCE) clear(); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(ev, clear);
  node.addEventListener('click', e => { if (long) { e.stopImmediatePropagation(); e.preventDefault(); long = false; } }, true);
  node.addEventListener('contextmenu', e => e.preventDefault());
}

const friendName = f => Object.values(CHARACTERS).find(c => c.friend === f)?.name ?? f;

// own: 手持ちのデータ(育成後のステータスで出す)。無ければ Lv1 の基本値
// opts.max: ガチャの「獲得詳細」。Lv50・覚醒5 の理論値で出す
export function showCharDetail(charId, own = null, opts = {}) {
  const c = CHARACTERS[charId];
  if (!c) return;
  const st = opts.max ? maxStatsOf(charId) : own ? statsOf(charId, own) : { ...c.base };
  const ov = el('div', 'cd-overlay');
  const box = el('div', 'cd-box');
  const pic = el('div', 'cd-pic');
  pic.append(portrait({ ...c, charId }, 'bust'));
  const main = el('div', 'cd-main');
  const h = el('h3');
  h.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank + ' '), document.createTextNode(c.name),
    el('small', null, opts.max ? `  Lv${GROWTH.maxLevel}/${GROWTH.maxLevel}  覚醒5/5  必殺ゲージ ${c.gaugeMax}` : `  Lv${own ? levelOf(own.exp).level : 1}${own?.awaken ? ` 覚醒${own.awaken}` : ''}  必殺ゲージ ${c.gaugeMax}`));
  const power = el('div', 'cd-power');
  power.append(el('span', null, opts.max ? '戦闘力(理論値)' : '戦闘力'), el('b', null, String(powerOfStats(charId, st))));
  const stats = el('div', 'cd-stats');
  for (const k of STAT_KEYS) { const r = el('div'); r.append(el('span', null, LABEL[k]), el('b', null, String(st[k]))); stats.append(r); }
  const sec = (title, rows) => { const d = el('div', 'cd-sec'); d.append(el('div', 'cd-title', title), ...rows); return d; };
  const traits = [c.trait, c.trait2].map(traitInfo).filter(Boolean).map(t => el('div', 'cd-row', `${t.name}: ${t.text}`));
  const skills = c.skills.map((sk, i) => {
    const r = el('div', 'cd-skill' + (i === 3 ? ' sp' : ''));
    const top = el('div', 'cd-sk-top');
    top.append(el('b', null, (i === 3 ? '必殺 ' : '') + sk.name), el('span', null, i === 3 ? `ゲージ ${c.gaugeMax}` : sk.mp ? `MP ${sk.mp}` : 'MP 0'));
    r.append(top, el('div', null, describeSkill(sk)));
    return r;
  });
  const fr = FRIENDSHIPS.filter(f => f.pair.includes(c.friend)).map(f => {
    const other = f.pair.find(p => p !== c.friend);
    return el('div', 'cd-row', `${friendName(other)}と: 「${f.skill.name}」${synergyText(f) ? '・' + synergyText(f) : ''}`);
  });
  const note = opts.max ? [el('div', 'cd-note', '※ Lv50・覚醒5 で、それぞれのステータスにポイントを上限まで振ったときの値です(ポイントの合計には上限があるので、全部同時には届きません)')] : [];
  if (opts.title) box.classList.add('titled');
  main.append(...(opts.title ? [el('div', 'cd-head', opts.title)] : []), h, power, stats, ...note, sec('特性', traits.length ? traits : [el('div', 'cd-row', 'なし')]), sec('技', skills),
    sec('友情技(相方と同じターンに必殺技)', fr.length ? fr : [el('div', 'cd-row', 'なし')]));
  const close = el('button', 'cd-close', '閉じる');
  const done = () => ov.remove();
  close.onclick = done;
  ov.addEventListener('click', e => { if (e.target === ov) done(); });
  box.append(pic, main, close);
  ov.append(box);
  document.getElementById('app').append(ov);
  return ov;
}
