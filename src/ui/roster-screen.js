import { CHARACTERS, ROLE_NAMES, displayName } from '../data/characters.js';
import { DEEP } from '../data/deep.js';
import { STAT_KEYS, STAT_NAMES, GROWTH, levelOf, statsOf } from '../game/growth.js';
import { openPoints as openPointsPop, openLevel as openLevelPop, openAwaken as openAwakenPop, growMarks, stopHold } from './grow-pop.js';
import { deepOf } from '../game/deep.js';
import { portrait, unitOf } from './portrait.js';
import { awakenStone, icon, skillIcon } from './icons.js';
import { MANAGERS, MANAGER_IDS } from '../data/managers.js';
import { ownedTeachers } from '../game/managers.js';
import { onLongPress, showCharDetail, showManagerDetail, teacherFace } from './char-detail.js';
import { describeSkill, traitInfo, comboText } from './describe.js';
import { openModal } from './modal.js';
import { powerOf, byPower } from '../game/power.js';
import { MAX_AWAKEN, stonesOf } from '../game/awaken.js';
import { $, el, noCharacters } from './dom.js';

// キャラクター強化(2026-12-15 UI 段階②): キャラの一覧 → 詳細(左に絵・レア度・属性、右に Lv・覚醒・深層・ステータス・技と特性)。
// Lv アップと覚醒はポップアップ

export function openRoster({ getSave, setSave, audio, onDeep, start = null, goGacha = null }) {
  let current = start && getSave().roster[start] ? start : null;   // null = 一覧
  let managersOpen = false;
  let rageOn = false;   // 逆鱗モードの顔と技で見る(逆鱗のあるキャラだけ。2026-12-25)
  let deepOn = true;   // ステータス欄: 深層解放の効果を入れて見るか(ON/OFF で見比べる。2026-12-17)
  const change = next => { if (next !== getSave()) { if (!setSave(next).ok) return false; audio?.playSe('se-tap'); } render(); };

  // ---- 一覧 ----
  function renderList(save) {
    const head = el('div', 'cs-head');
    head.append(el('span', 'cs-count', `手持ち ${byPower(save).length}体`), el('span', 'cs-wallet', `聖晶 ${save.shards || 0}`));
    const grid = el('div', 'cs-grid');
    const toggle = el('button', 'n-btn', managersOpen ? 'キャラ' : '担任');
    toggle.id = managersOpen ? 'roster-characters' : 'roster-managers';
    toggle.onclick = () => { audio?.playSe('se-tap'); managersOpen = !managersOpen; render(); };
    if (managersOpen) {
      const owned = ownedTeachers(save);
      head.replaceChildren(el('span', 'cs-count', `担任 ${owned.length}/${MANAGER_IDS.length}人`), toggle);
      for (const id of MANAGER_IDS) {
        const b = el('button', 'cs-card');
        b.disabled = !owned.includes(id);
        if (b.disabled) {
          b.append(el('span', 'manager-shadow'), el('b', '', '？？？'));
        } else {
          b.append(teacherFace(id), el('b', '', MANAGERS[id].name + '先生'));
          b.onclick = () => { audio?.playSe('se-tap'); showManagerDetail(id); };
        }
        grid.append(b);
      }
      $('roster').replaceChildren(head, grid);
      return;
    }
    head.append(toggle);
    const ids = byPower(save);
    if (!ids.length) grid.append(noCharacters(goGacha, audio));
    for (const id of ids) {
      const c = CHARACTERS[id], own = save.roster[id];
      const b = el('button', `cs-card ${c.rank.toLowerCase()}`);
      const pic = el('span', 'cs-pic');
      pic.append(portrait(unitOf(id), 'face'));
      const info = el('span', 'cs-info');
      info.append(el('span', `rk ${c.rank.toLowerCase()}`, c.rank), el('b', null, c.name), ...(c.limited ? [el('small', 'ltd', '限定')] : []), el('small', null, `Lv${levelOf(own.exp).level}${own.awaken ? `・覚醒${own.awaken}` : ''}`), el('small', 'pw', `戦闘力 ${powerOf(id, own)}`));
      b.append(pic, info, el('span', `cs-role r-${c.role}`, ROLE_NAMES[c.role] ?? ''));
      b.onclick = () => { audio?.playSe('se-tap'); current = id; render(); };
      onLongPress(b, () => showCharDetail(id, getSave().roster[id], { wardrobe: growCtx }));
      grid.append(b);
    }
    $('roster').replaceChildren(head, grid);
  }

  // ---- 詳細(スクロールしない): 左に絵、右に数字・ステータス(見るだけ)・技と特性・ボタン ----
  // ポイントの振り分けは「ステータス」のポップアップで行う
  function renderDetail(save) {
    const ids = byPower(save), at = ids.indexOf(current);
    const c = CHARACTERS[current], own = save.roster[current], lv = levelOf(own.exp);
    const view = !deepOn ? { ...own, deep: undefined } : own;   // OFF: 深層解放なし(オンライン対戦の強さ)
    const st = statsOf(current, view);

    // 左: 絵・レア度・属性・名前・前後
    const left = el('div', 'cs-left');
    const pic = el('div', 'cs-big');
    const rage = rageOn && !!c.rageSkills;
    pic.append(portrait({ ...unitOf(current), rage }, 'bust'));
    const id0 = current;
    onLongPress(pic, () => showCharDetail(id0, getSave().roster[id0], { wardrobe: growCtx }));
    const name = el('div', 'cs-name');
    name.append(el('span', `cs-rank ${c.rank.toLowerCase()}`, c.rank), el('span', `cs-role r-${c.role}`, ROLE_NAMES[c.role] ?? ''), el('b', null, displayName(c)));
    const nav = (dir, cls, label) => {
      const b = el('button', `cs-nav ${cls}`);
      b.setAttribute('aria-label', label);
      b.append(icon(dir < 0 ? 'back' : 'next'));
      b.disabled = ids.length < 2;
      b.onclick = () => { audio?.playSe('se-tap'); current = ids[(at + dir + ids.length) % ids.length]; render(); };
      return b;
    };
    left.append(pic, name, nav(-1, 'prev', '前のキャラ'), nav(1, 'next', '次のキャラ'));
    if (c.rageSkills) {
      const b = el('button', 'n-btn rage-tg' + (rage ? ' on' : ''), '逆鱗');
      b.setAttribute('aria-pressed', String(rage));
      b.onclick = () => { audio?.playSe('se-tap'); rageOn = !rageOn; render(); };
      left.append(b);
    }

    // 右上: Lv・覚醒・深層
    const top = el('div', 'cs-top');
    const big = (label, value, sub, cls = '') => { const d = el('div', `cs-num ${cls}`); d.append(el('span', null, label), el('b', null, value), el('small', null, sub)); return d; };
    top.append(big('Lv', `${lv.level}`, `/${GROWTH.maxLevel}`), big('覚醒', `${own.awaken}`, `/${MAX_AWAKEN}`, 'awk'));
    top.append(big('深層解放', `${deepOf(own).filter(Boolean).length}`, `/${DEEP.slots}`, 'deep'));

    // ステータス(見るだけ)
    const table = el('div', 'cs-stats n-frame');
    const row = (label, value, cls = '') => { const r = el('div', `cs-st ${cls}`); r.append(el('span', null, label), el('b', null, String(value))); return r; };
    const tg = el('div', 'cs-st-head cs-deep-tg');
    const deepTg = el('button', `n-btn cs-tg${deepOn ? ' on' : ''}`, `深層解放 ${deepOn ? 'ON' : 'OFF'}`);
    deepTg.setAttribute('aria-pressed', String(deepOn));
    deepTg.onclick = () => { audio?.playSe('se-tap'); deepOn = !deepOn; render(); };
    tg.append(deepTg, el('small', null, deepOn ? '深層解放の効果込み' : 'フレンド戦での強さ'));
    table.append(tg);
    table.append(row('戦闘力', powerOf(current, view), 'pw'), ...STAT_KEYS.map(k => row(STAT_NAMES[k], st[k])));

    // 技と特性のアイコン(押すと説明)
    const kit = el('div', 'cs-kit n-frame');
    const skRow = el('div', 'cs-icons');
    (rage ? c.rageSkills : c.skills).forEach((sk, i) => {
      const b = el('button', `cs-ic${i === 3 ? ' sp' : ''}`);
      b.setAttribute('aria-label', sk.name);
      b.append(icon(skillIcon(sk)), el('small', null, i === 3 ? '必殺' : sk.mp ? `MP${sk.mp}` : 'MP0'));
      b.onclick = () => {
        const body = [el('p', null, describeSkill(sk)), el('p', 'cs-note', i === 3 ? `必殺ゲージ ${c.gaugeMax} で使える` : `MP ${sk.mp || 0}`)];
        const combo = i === 3 ? comboText(sk) : null;
        if (combo) body.push(el('p', 'cs-note', combo));
        openModal({ title: sk.name, body, actions: [{ label: '閉じる', primary: true }] });
      };
      skRow.append(b);
    });
    const trRow = el('div', 'cs-icons tr');
    for (const t of [rage ? c.rageTrait : c.trait, c.trait2].map(traitInfo).filter(Boolean)) {
      const b = el('button', 'cs-ic tr');
      b.setAttribute('aria-label', t.name);
      b.append(icon('trait'), el('small', null, t.name));
      b.onclick = () => openModal({ title: `特性: ${t.name}`, body: el('p', null, t.text), actions: [{ label: '閉じる', primary: true }] });
      trRow.append(b);
    }
    kit.append(el('div', 'cs-kit-t', rage ? '逆鱗モードの技' : '技'), skRow, el('div', 'cs-kit-t', '特性'), trRow);

    // 下: 覚醒石と大きいボタン(飴は上の帯に出ているので出さない)
    const foot = el('div', 'cs-foot');
    const stone = el('button', 'cs-chip stone');
    stone.append(awakenStone(current), el('span', null, '覚醒石'), el('b', null, String(stonesOf(save, current))));
    stone.onclick = () => openAwaken();
    const act = (label, onClick, { off = false, mark = false, cls = '' } = {}) => {
      const b = el('button', `n-btn cs-act ${cls}`, label);
      b.disabled = off;
      if (mark) b.append(el('i', 'cs-mark', '!'));
      b.onclick = onClick;
      return b;
    };
    const mk = growMarks(save, current);
    foot.append(stone,
      act('Lv強化', () => openLevel(), { off: mk.levelOff, mark: mk.level }),
      act('覚醒', () => openAwaken(), { off: mk.awakenOff, mark: mk.awaken }),
      act('ステータス', () => openPoints(), { mark: mk.points }));
    foot.append(act('深層解放', () => { audio?.playSe('se-tap'); onDeep(current); }, { cls: 'primary' }));

    const right = el('div', 'cs-right');
    const mid = el('div', 'cs-mid');
    mid.append(table, kit);
    right.append(top, mid, foot);
    $('roster').replaceChildren(left, right);
  }

  // ---- 育成のポップアップ(grow-pop.js。編成の長押しの詳細と同じもの) ----
  const growCtx = { getSave, setSave, audio, onChange: () => render() };
  const openPoints = () => openPointsPop(current, growCtx);
  const openLevel = () => openLevelPop(current, growCtx);
  const openAwaken = () => openAwakenPop(current, growCtx);

  function render() {
    stopHold();
    const save = getSave();
    if (current && !save.roster[current]) current = null;
    $('roster').classList.toggle('cs-detail', !!current);
    // 上の帯の「キャラクター強化」の左の矢印: 詳細なら一覧へ、一覧なら強化・編成へ
    if (current) renderDetail(save); else renderList(save);
  }

  render();
  return {
    refresh: render,
    handleBack() {
      if (!current) return false;
      current = null;
      render();
      return true;
    },
  };
}
