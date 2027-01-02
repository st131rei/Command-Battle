import { MANAGERS } from '../data/managers.js';
import { deepEffects } from '../game/deep.js';
import { CHARACTERS, displayName } from '../data/characters.js';
import { levelOf, statsOf, STAT_KEYS, STAT_NAMES, maxStatsOf, GROWTH } from '../game/growth.js';
import { describeSkill, traitInfo, comboText } from './describe.js';
import { powerOfStats } from '../game/power.js';
import { portrait } from './portrait.js';
import { icon } from './icons.js';
import { specLines } from './spec-lines.js';
import { el, rankTag } from './dom.js';
import { openLevel, openAwaken, openPoints, growMarks } from './grow-pop.js';
import { costumeChoices, equipCostume } from '../game/shop.js';

// ガチャ・キャラ・編成の画面で使うキャラ詳細(長押しで開く)。バトル中の詳細とは別(こちらは px で組む)
const LONG_PRESS_MS = 450;

// 長押しで onLong。長押しのあとに来る click は止める(選択などが動かないように)。バトルの札もこれを使う
// 指が少し動いた・画面がスクロールしたら長押しにしない(スクロールのつもりで詳細が出ないように)
// onLong が false を返したら長押しにしない(後の click は普通に届く)。scroll: false ならスクロールでは取り消さない
const MOVE_TOLERANCE = 10;
export function onLongPress(node, onLong, { scroll = true } = {}) {
  let t = null, long = false, x0 = 0, y0 = 0;
  const clear = () => { clearTimeout(t); t = null; if (scroll) window.removeEventListener('scroll', clear, true); };
  node.addEventListener('pointerdown', e => {
    long = false; clear();
    x0 = e.clientX; y0 = e.clientY;
    if (scroll) window.addEventListener('scroll', clear, true);   // どこかがスクロールしたら取り消す
    t = setTimeout(() => {
      clear(); long = onLong() !== false;
      // 指を札の外で離すと click が来ず long が残る。次にどこかを押したら解く(中のボタンの1回目を捨てないように)
      if (long) document.addEventListener('pointerdown', () => { long = false; }, { once: true, capture: true });
    }, LONG_PRESS_MS);
  });
  node.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > MOVE_TOLERANCE) clear(); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(ev, clear);
  node.addEventListener('click', e => { if (long) { e.stopImmediatePropagation(); e.preventDefault(); long = false; } }, true);
  node.addEventListener('contextmenu', e => e.preventDefault());
}


// own: 手持ちのデータ(育成後のステータスで出す)。無ければ Lv1 の基本値
// opts.max: ガチャの「獲得詳細」。Lv50・覚醒5 の理論値で出す
// opts.grow: { getSave, setSave, audio, onChange }。Lv強化・覚醒・ステータスのボタンを出し、その場で育てられる
//   (編成・バトル前の画面で長押し。画面は移らない。2026-12-18)。onChange は育てたあと下の画面を描き直すため
export function showCharDetail(charId, own = null, opts = {}) {
  const c = CHARACTERS[charId];
  if (!c) return;
  const ov = el('div', 'cd-overlay');
  const box = el('div', 'cd-box');
  const grow = opts.grow && !opts.max ? opts.grow : null;
  let rage = false;   // 逆鱗モードの顔と技で見る(逆鱗のあるキャラだけ。2026-12-25)
  const fill = () => {
    if (grow) {
      own = grow.getSave().roster[charId];
      if (!own) { ov.remove(); return; }
    }
    const y = box.querySelector('.cd-main')?.scrollTop || 0;   // 描き直しても読んでいた所のまま
    box.replaceChildren(...build(own));
    box.querySelector('.cd-main').scrollTop = y;
  };
  const build = own => {
    const st = opts.max ? maxStatsOf(charId) : own ? statsOf(charId, own) : { ...c.base };
    const pic = el('div', 'cd-pic');
    pic.append(portrait({ ...c, charId, rage }, 'bust'));
    if (c.rageSkills) {
      const b = el('button', 'n-btn rage-tg' + (rage ? ' on' : ''), '逆鱗');
      b.setAttribute('aria-pressed', String(rage));
      b.onclick = () => { rage = !rage; fill(); };
      pic.append(b);
    }
    // 着せ替え(2026-12-26): 自分のカードで、そのカードのコスチュームを持っていれば絵の下に並べる。押すとすぐ着替える
    const ward = opts.wardrobe ?? grow;
    const looks = ward && !opts.max && own ? costumeChoices(ward.getSave(), charId) : [];
    if (looks.length) {
      const row = el('div', 'cd-choices cd-looks');
      for (const k of looks) {
        const b = el('button', 'cd-choice' + (k.on ? ' on' : ''), k.name);
        b.setAttribute('aria-pressed', String(k.on));
        b.onclick = () => {
          if (k.on) return;
          ward.audio?.playSe?.('se-tap');
          if (!ward.setSave(equipCostume(ward.getSave(), charId, k.id)).ok) return;   // 同期中などで保存できなければ着替えない
          fill();
          ward.onChange?.();
        };
        row.append(b);
      }
      pic.append(row);
    }
    const main = el('div', 'cd-main');
    const h = el('h3');
    h.append(rankTag(c.rank, c.rank + ' '), document.createTextNode(displayName(c)),
      el('small', null, opts.max ? `  Lv${GROWTH.maxLevel}/${GROWTH.maxLevel}  覚醒5/5  必殺ゲージ ${c.gaugeMax}` : `  Lv${own ? levelOf(own.exp).level : 1}${own?.awaken ? ` 覚醒${own.awaken}` : ''}  必殺ゲージ ${c.gaugeMax}`));
    const power = el('div', 'cd-power');
    power.append(el('span', null, opts.max ? '戦闘力(理論値)' : '戦闘力'), el('b', null, String(powerOfStats(charId, st, own && !opts.max ? deepEffects(own) : null))));
    const stats = el('div', 'cd-stats');
    for (const k of STAT_KEYS) { const r = el('div'); r.append(el('span', null, STAT_NAMES[k]), el('b', null, String(st[k]))); stats.append(r); }
    const sec = (title, rows) => { const d = el('div', 'cd-sec'); d.append(el('div', 'cd-title', title), ...rows); return d; };
    const traits = [rage ? c.rageTrait : c.trait, c.trait2].map(traitInfo).filter(Boolean).map(t => el('div', 'cd-row', `${t.name}: ${t.text}`));
    const skills = (rage ? c.rageSkills : c.skills).map((sk, i) => {
      const r = el('div', 'cd-skill' + (i === 3 ? ' sp' : ''));
      const top = el('div', 'cd-sk-top');
      top.append(el('b', null, (i === 3 ? '必殺 ' : '') + sk.name), el('span', null, i === 3 ? `ゲージ ${c.gaugeMax}` : sk.mp ? `MP ${sk.mp}` : 'MP 0'));
      r.append(top, el('div', null, describeSkill(sk)));
      return r;
    });
    const bonus = c.skills[3].combo ? [el('div', 'cd-row', `「${c.skills[3].name}」に ${c.skills[3].combo.text}`)] : [];
    const note = opts.max ? [el('div', 'cd-note', '※ ステータスごとに、ポイントを上限まで振ったときの値です')] : [];
    // opts.choices: 切り替えて見られるキャラ(ガチャのピックアップが2人いるときなど。2026-12-18)
    const choices = (opts.choices || []).filter(id => CHARACTERS[id]);
    const pick = el('div', 'cd-choices');
    for (const id of choices.length > 1 ? choices : []) {
      const b = el('button', 'cd-choice' + (id === charId ? ' on' : ''), `${CHARACTERS[id].rank} ${displayName(CHARACTERS[id])}`);
      b.onclick = () => { if (id !== charId) { ov.remove(); showCharDetail(id, own, opts); } };
      pick.append(b);
    }
    // 育成のボタン(印の「!」はキャラクター強化の画面と同じ)
    const growRow = [];
    if (grow) {
      const ctx = { ...grow, onChange: () => { fill(); grow.onChange?.(); } };
      const mk = growMarks(grow.getSave(), charId);
      const row = el('div', 'cd-grow');
      const act = (label, fn, off, mark) => {
        const b = el('button', 'n-btn cs-act', label);
        b.disabled = off;
        if (mark) b.append(el('i', 'cs-mark', '!'));
        b.onclick = () => fn(charId, ctx);
        return b;
      };
      row.append(act('Lv強化', openLevel, mk.levelOff, mk.level), act('覚醒', openAwaken, mk.awakenOff, mk.awaken), act('ステータス', openPoints, false, mk.points));
      growRow.push(row);
    }
    main.append(...(opts.title ? [el('div', 'cd-head', opts.title)] : []), ...(pick.childElementCount ? [pick] : []), h, power, stats, ...growRow, ...note, sec('特性', traits.length ? traits : [el('div', 'cd-row', 'なし')]), sec(rage ? '逆鱗モードの技' : '技', skills),
      sec('連携ボーナス', bonus.length ? bonus : [el('div', 'cd-row', 'なし')]));
    const close = el('button', 'n-iconbtn cd-x');
    close.setAttribute('aria-label', '閉じる');
    close.append(icon('close'));
    close.onclick = done;
    const spec = el('div', 'cd-main');
    const panel = el('div', 'cd-panel');
    panel.append(detailTabs(charId, main, spec), main, spec);
    return [pic, panel, close];
  };
  const done = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) done(); });
  if (opts.title) box.classList.add('titled');
  fill();
  ov.append(box);
  document.getElementById('app').append(ov);
  return ov;
}

// 詳細とバトルで共通。仕様は最初に開いたときだけ作る。
export function detailTabs(charId, status, spec, change = () => {}) {
  const tabs = el('div', 'detail-tabs');
  const stats = el('button', '', 'ステータス'), rules = el('button', '', '仕様');
  function select(open) {
    status.hidden = open;
    spec.hidden = !open;
    stats.setAttribute('aria-pressed', String(!open));
    rules.setAttribute('aria-pressed', String(open));
    if (open && !spec.childElementCount) {
      for (const { h, p } of specLines(charId)) {
        const section = el('section', 'spec-section');
        section.append(el('b', '', h), ...p.map(line => el('div', '', line)));
        spec.append(section);
      }
    }
    change(open);
  }
  stats.onclick = () => select(false);
  rules.onclick = () => select(true);
  tabs.append(stats, rules);
  select(false);
  return tabs;
}


export function teacherFace(id) {
  const face = el('img', 'manager-face');
  face.alt = '';
  face.onerror = () => face.remove();
  face.src = 'assets/chars/t-' + id + '.jpg';
  return face;
}

function managerDialog(title) {
  const overlay = el('div', 'cd-overlay');
  const box = el('div', 'cd-box manager-box');
  const close = el('button', 'n-btn', '閉じる');
  close.onclick = () => overlay.remove();
  box.append(el('b', 'cd-title', title));
  overlay.append(box);
  document.getElementById('app').append(overlay);
  return { overlay, box, close };
}

export function showManagerDetail(id) {
  const m = MANAGERS[id];
  const { box, close } = managerDialog(m.name);
  const allies = m.likes === 'all' ? '味方全員' : m.likes.map(friend => CHARACTERS[friend + '-sr'].name).join('・');
  box.append(teacherFace(id), el('b', 'cd-title', '特性'), el('div', 'cd-row', '対象　' + allies),
    el('div', 'cd-row', m.trait.text),
    el('b', 'cd-title', m.skill.name + '・' + m.uses + '回'), el('div', 'cd-row', m.skill.text), close);
}

export function managerBadge(id, cls) {
  const b = el('button', cls);
  if (id) {
    b.append(teacherFace(id), el('span', '', MANAGERS[id].name));
    onLongPress(b, () => showManagerDetail(id));
  } else b.textContent = 'なし';
  return b;
}

// card: 編成画面のキャラの枠と同じ形(四角い顔・名前・スキル名)
export function managerSlot(ids, selected, choose, { card = false } = {}) {
  let slot;
  if (card) {
    slot = el('button', 'team-slot manager-slot' + (selected ? ' filled' : ''));
    if (selected) {
      const m = MANAGERS[selected];
      slot.append(portrait({ charId: 't-' + selected }, 'face', { src: 'assets/chars/t-' + selected + '.jpg', face: 't-' + selected }),
        el('span', 'ts-name', '担任 ' + m.name), el('span', 'pw', m.skill.name));
      onLongPress(slot, () => showManagerDetail(selected));
    } else slot.textContent = '担任なし';
  } else {
    slot = managerBadge(selected, 'n-btn manager-slot');
    slot.prepend(el('b', '', '担任'));
  }
  slot.onclick = () => {
    const { overlay, box, close } = managerDialog('担任を選ぶ');
    const list = el('div', 'manager-list');
    for (const id of ids) {
      const b = managerBadge(id, 'n-btn manager-option' + (selected === id ? ' primary' : ''));
      b.onclick = () => { overlay.remove(); choose(id); };
      list.append(b);
    }
    const remove = el('button', 'n-btn manager-remove', '外す');
    remove.disabled = !selected;
    remove.onclick = () => { overlay.remove(); choose(null); };
    box.append(list, remove, close);
  };
  return slot;
}
