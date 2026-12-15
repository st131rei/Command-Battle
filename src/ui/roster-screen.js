import { CHARACTERS, ROLE_NAMES } from '../data/characters.js';
import { DEEP } from '../data/deep.js';
import { STAT_KEYS, GROWTH, levelOf, pointsLeft, statsOf, feedCandy, candyToMax, assign, resetPoints, capOf, autoAssign } from '../game/growth.js';
import { deepOf } from '../game/deep.js';
import { portrait } from './portrait.js';
import { awakenStone, icon, skillIcon } from './icons.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { describeSkill, traitInfo, comboText } from './describe.js';
import { openModal } from './modal.js';
import { powerOf, byPower } from '../game/power.js';
import { MAX_AWAKEN, SHARD_PRICE, awakenTo, exchange, stonesOf, stonesSpent, stonesNeeded } from '../game/awaken.js';

// キャラクター強化(2026-12-15 UI 段階②): キャラの一覧 → 詳細(左に絵・レア度・属性、右に Lv・覚醒・深層・ステータス・技と特性)。
// Lv アップと覚醒はポップアップ
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const LABEL = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };
const unitOf = id => ({ ...CHARACTERS[id], charId: id });

// 押している間くり返す(最初は 400ms 待ち、だんだん速く)。click は使わない。
// fn が false を返す(もう変わらない)・指を離す(画面のどこでも)・描き直しで、くり返しを止める
let holdTimer = null;
const stopHold = () => { clearTimeout(holdTimer); holdTimer = null; };
for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, stopHold);
function holdRepeat(btn, fn) {
  btn.addEventListener('pointerdown', e => {
    if (btn.disabled) return;
    e.preventDefault();
    stopHold();
    if (!fn()) return;
    let n = 0;
    const loop = () => { n++; holdTimer = fn() ? setTimeout(loop, Math.max(30, 180 - n * 15)) : null; };
    holdTimer = setTimeout(loop, 400);
  });
  btn.addEventListener('pointerleave', stopHold);
  btn.addEventListener('contextmenu', e => e.preventDefault());
  // キーボード(Enter / Space)では1回ずつ
  btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
}

export function openRoster({ show, getSave, setSave, audio, onDeep = null, start = null, onBack = null }) {
  let current = start && getSave().roster[start] ? start : null;   // null = 一覧
  const change = next => { if (next !== getSave()) { setSave(next); audio?.playSe('se-tap'); } render(); };

  // ---- 一覧 ----
  function renderList(save) {
    const head = el('div', 'cs-head');
    const back = el('button', 'n-btn cs-back', 'もどる');
    back.onclick = () => { audio?.playSe('se-tap'); onBack?.(); };
    head.append(back, el('span', 'cs-count', `手持ち ${byPower(save).length}体`), el('span', 'cs-wallet', `飴 ${save.candy}・聖晶 ${save.shards || 0}`));
    const grid = el('div', 'cs-grid');
    const ids = byPower(save);
    if (!ids.length) grid.append(el('p', 'empty', 'まだキャラがいません。ガチャで仲間を集めましょう'));
    for (const id of ids) {
      const c = CHARACTERS[id], own = save.roster[id];
      const b = el('button', `cs-card ${c.rank.toLowerCase()}`);
      const pic = el('span', 'cs-pic');
      pic.append(portrait(unitOf(id), 'face'));
      const info = el('span', 'cs-info');
      info.append(el('span', `rk ${c.rank.toLowerCase()}`, c.rank), el('b', null, c.name), el('small', null, `Lv${levelOf(own.exp).level}${own.awaken ? `・覚醒${own.awaken}` : ''}`), el('small', 'pw', `戦闘力 ${powerOf(id, own)}`));
      b.append(pic, info, el('span', `cs-role r-${c.role}`, ROLE_NAMES[c.role] ?? ''));
      b.onclick = () => { audio?.playSe('se-tap'); current = id; render(); };
      onLongPress(b, () => showCharDetail(id, getSave().roster[id]));
      grid.append(b);
    }
    $('roster').replaceChildren(head, grid);
  }

  // ---- 詳細 ----
  function renderDetail(save) {
    const ids = byPower(save), at = ids.indexOf(current);
    const c = CHARACTERS[current], own = save.roster[current], lv = levelOf(own.exp);

    // 左: 絵・レア度・属性・名前・前後
    const left = el('div', 'cs-left');
    const pic = el('div', 'cs-big');
    pic.append(portrait(unitOf(current), 'bust'));
    const id0 = current;
    onLongPress(pic, () => showCharDetail(id0, getSave().roster[id0]));
    const name = el('div', 'cs-name');
    name.append(el('span', `cs-rank ${c.rank.toLowerCase()}`, c.rank), el('span', `cs-role r-${c.role}`, ROLE_NAMES[c.role] ?? ''), el('b', null, c.name));
    const nav = (dir, cls, label) => {
      const b = el('button', `cs-nav ${cls}`);
      b.setAttribute('aria-label', label);
      b.append(icon(dir < 0 ? 'back' : 'next'));
      b.disabled = ids.length < 2;
      b.onclick = () => { audio?.playSe('se-tap'); current = ids[(at + dir + ids.length) % ids.length]; render(); };
      return b;
    };
    const back = el('button', 'n-btn cs-back', '一覧へ');
    back.onclick = () => { audio?.playSe('se-tap'); current = null; render(); };
    left.append(pic, name, nav(-1, 'prev', '前のキャラ'), nav(1, 'next', '次のキャラ'), back);

    // 右上: Lv・覚醒・深層・戦闘力
    const top = el('div', 'cs-top');
    const big = (label, value, sub, cls = '') => { const d = el('div', `cs-num ${cls}`); d.append(el('span', null, label), el('b', null, value), sub ? el('small', null, sub) : ''); return d; };
    top.append(big('Lv', `${lv.level}`, `/${GROWTH.maxLevel}`),
      big('覚醒', `${own.awaken}`, `/${MAX_AWAKEN}`, 'awk'));
    if (onDeep) top.append(big('深層解放', `${deepOf(own).filter(Boolean).length}`, `/${DEEP.slots}`, 'deep'));
    const pw = big('戦闘力', '', '', 'pw');
    top.append(pw);

    // ステータスの表(ポイントの −/+・おまかせ・振り直し)
    const table = el('div', 'cs-stats n-frame');
    const thead = el('div', 'cs-st-head');
    const leftEl = el('b');
    const ptLabel = el('span', 'cs-pts');
    ptLabel.append('残りポイント ', leftEl);
    const auto = el('button', 'cs-mini', 'おまかせ');
    const reset = el('button', 'cs-mini', '振り直し');
    thead.append(ptLabel, auto, reset);
    table.append(thead);
    const rows = [];
    for (const k of STAT_KEYS) {
      const row = el('div', 'cs-st');
      const minus = el('button', 'cs-pm', '−'), plus = el('button', 'cs-pm', '+'), val = el('b'), sub = el('small');
      holdRepeat(minus, () => step(k, -1));
      holdRepeat(plus, () => step(k, 1));
      rows.push({ k, minus, plus, val, sub });
      const nm = el('span', 'cs-st-name');
      nm.append(el('span', null, LABEL[k]), sub);
      row.append(nm, val, minus, plus);
      table.append(row);
    }
    // 押している間は画面を作り直さず、数字とボタンだけ書き換える
    const refresh = () => {
      const sv = getSave(), o = sv.roster[current], stt = statsOf(current, o);
      pw.querySelector('b').textContent = String(powerOf(current, o));
      leftEl.textContent = pointsLeft(o);
      ptLabel.classList.toggle('has', pointsLeft(o) > 0);
      for (const { k, minus, plus, val, sub } of rows) {
        val.textContent = stt[k];
        const n = o.points?.[k] || 0;
        sub.textContent = `${n ? `+${n}` : ''}${stt[k] >= Math.round(capOf(current, k) * (1 + GROWTH.awakenBonus * (o.awaken || 0))) ? ' 上限' : ''}`;
        minus.disabled = !(o.points?.[k] > 0);
        plus.disabled = assign(sv, current, k, 1) === sv;   // 残りポイントが無い・上限
      }
      reset.disabled = STAT_KEYS.every(k => !o.points?.[k]);
      auto.disabled = STAT_KEYS.every(k => assign(sv, current, k, 1) === sv);   // 1つも振れない
    };
    const step = (k, d) => {
      const sv = getSave(), next = assign(sv, current, k, d);
      if (next === sv) return false;
      setSave(next);
      audio?.playSe('se-tap');
      refresh();
      return assign(next, current, k, d) !== next;   // まだ続けられるか
    };
    auto.onclick = () => change(autoAssign(getSave(), current));
    reset.onclick = () => change(resetPoints(getSave(), current));

    // 技と特性のアイコン(押すと説明)
    const kit = el('div', 'cs-kit n-frame');
    const skRow = el('div', 'cs-icons');
    c.skills.forEach((sk, i) => {
      const b = el('button', `cs-ic${i === 3 ? ' sp' : ''}`);
      b.setAttribute('aria-label', sk.name);
      b.append(icon(skillIcon(sk)), el('small', null, i === 3 ? '必殺' : sk.mp ? `MP${sk.mp}` : 'MP0'));
      b.onclick = () => {
        const body = [el('p', null, describeSkill(sk))];
        if (i === 3) body.push(el('p', 'cs-note', `必殺ゲージ ${c.gaugeMax} で使える`));
        else body.push(el('p', 'cs-note', `MP ${sk.mp || 0}`));
        const combo = i === 3 ? comboText(sk) : null;
        if (combo) body.push(el('p', 'cs-note', combo));
        openModal({ title: sk.name, body, actions: [{ label: '閉じる', primary: true }] });
      };
      skRow.append(b);
    });
    const trRow = el('div', 'cs-icons');
    for (const t of [c.trait, c.trait2].map(traitInfo).filter(Boolean)) {
      const b = el('button', 'cs-ic tr');
      b.setAttribute('aria-label', t.name);
      b.append(icon('trait'), el('small', null, t.name));
      b.onclick = () => openModal({ title: `特性: ${t.name}`, body: el('p', null, t.text), actions: [{ label: '閉じる', primary: true }] });
      trRow.append(b);
    }
    kit.append(el('div', 'cs-kit-t', '技'), skRow, el('div', 'cs-kit-t', '特性'), trRow);

    // 下: 持ち物と大きいボタン
    const foot = el('div', 'cs-foot');
    const chip = (cls, label, value, onClick) => {
      const b = el(onClick ? 'button' : 'div', `cs-chip ${cls}`);
      if (cls === 'stone') b.append(awakenStone(current));
      b.append(el('span', null, label), el('b', null, String(value)));
      if (onClick) b.onclick = onClick;
      return b;
    };
    const lvBtn = el('button', 'n-btn cs-act', 'Lv強化');
    lvBtn.disabled = !lv.need;
    lvBtn.onclick = () => openLevel();
    const awkBtn = el('button', 'n-btn cs-act', '覚醒');
    awkBtn.disabled = own.awaken >= MAX_AWAKEN;
    awkBtn.onclick = () => openAwaken();
    foot.append(chip('candy', '飴', save.candy, () => openLevel()), chip('stone', '覚醒石', stonesOf(save, current), () => openAwaken()), lvBtn, awkBtn);
    if (onDeep) {
      const dp = el('button', 'n-btn primary cs-act', '深層解放');
      dp.onclick = () => { audio?.playSe('se-tap'); onDeep(current); };
      foot.append(dp);
    }

    const right = el('div', 'cs-right');
    const mid = el('div', 'cs-mid');
    mid.append(table, kit);
    right.append(top, mid, foot);
    $('roster').replaceChildren(left, right);
    refresh();
  }

  // ---- Lv強化(飴): 使う数を −/+(長押しで連続)・最大で選ぶ。Lv a ▶ b ----
  function openLevel() {
    audio?.playSe('se-tap');
    const id = current, own0 = getSave().roster[id];
    const max = Math.min(getSave().candy, candyToMax(own0));
    let qty = max ? 1 : 0;
    const box = el('div', 'cs-pop');
    const cmp = el('div', 'cs-cmp');
    const num = el('b', 'cs-qty');
    const minus = el('button', 'n-btn', '−'), plus = el('button', 'n-btn', '+'), all = el('button', 'n-btn', '最大');
    const note = el('p', 'cs-note');
    const update = () => {
      const now = levelOf(own0.exp), after = levelOf(own0.exp + qty * GROWTH.expPerCandy);
      cmp.replaceChildren(el('span', null, `Lv ${now.level}`), el('i', null, '▶'), el('b', null, `Lv ${after.level}`));
      num.textContent = `飴 ${qty}個`;
      note.textContent = max === 0
        ? (now.need ? '飴がありません(ガチャ・CPU戦で手に入る)' : 'Lv50(最大)です')
        : `手持ち ${getSave().candy}個${after.need ? `・次の Lv まであと ${after.need - after.into}` : '・最大'}`;
      minus.disabled = qty <= 1;
      plus.disabled = all.disabled = qty >= max;
    };
    holdRepeat(minus, () => { if (qty <= 1) return false; qty--; update(); return qty > 1; });
    holdRepeat(plus, () => { if (qty >= max) return false; qty++; update(); return qty < max; });
    all.onclick = () => { qty = max; update(); };
    const row = el('div', 'cs-qrow');
    row.append(minus, num, plus, all);
    box.append(cmp, row, note);
    update();
    openModal({ title: 'Lv強化', body: box, actions: [
      { label: 'あげる', primary: true, onClick: () => {
        const next = feedCandy(getSave(), id, qty);
        if (next === getSave()) return true;
        setSave(next); audio?.playSe('se-buff'); render();
        return true;
      } },
      { label: 'キャンセル' },
    ] });
  }

  // ---- 覚醒: 段階 a ▶ b、必要な覚醒石。段階を −/+/最大で選ぶ。ここでは砕けない(砕くのは「覚醒石変換」) ----
  function openAwaken() {
    audio?.playSe('se-tap');
    const id = current, c = CHARACTERS[id];
    const box = el('div', 'cs-pop');
    let target = 0;
    const draw = () => {
      const sv = getSave(), own = sv.roster[id], have = stonesOf(sv, id);
      // 手持ちの石で届く一番上の段階
      let reach = own.awaken;
      while (reach < MAX_AWAKEN && stonesSpent(reach + 1) - stonesSpent(own.awaken) <= have) reach++;
      target = Math.max(Math.min(own.awaken + 1, MAX_AWAKEN), Math.min(target || own.awaken + 1, MAX_AWAKEN));
      const need = stonesSpent(target) - stonesSpent(own.awaken);
      const cmp = el('div', 'cs-cmp');
      cmp.append(el('span', null, `覚醒 ${own.awaken}`), el('i', null, '▶'), el('b', null, `覚醒 ${target}`));
      const mat = el('div', 'cs-mat');
      mat.append(awakenStone(id), el('span', null, `${c.name}の覚醒石`), el('b', have >= need ? 'ok' : 'ng', `${have}/${need}`));
      const row = el('div', 'cs-qrow');
      const minus = el('button', 'n-btn', '−'), plus = el('button', 'n-btn', '+'), all = el('button', 'n-btn', '最大');
      minus.disabled = target <= own.awaken + 1;
      plus.disabled = target >= MAX_AWAKEN;
      all.disabled = reach <= own.awaken || target === reach;
      minus.onclick = () => { target--; draw(); };
      plus.onclick = () => { target++; draw(); };
      all.onclick = () => { target = reach; draw(); };
      row.append(minus, el('b', 'cs-qty', `覚醒段階 ${target}/${MAX_AWAKEN}`), plus, all);
      const ex = el('button', 'n-btn cs-ex', `聖晶 ${SHARD_PRICE[c.rank]} で覚醒石1個と交換(手持ち ${sv.shards || 0})`);
      // 覚醒に使い切れない分は交換できない(交換しても砕くと損になるので)
      ex.disabled = c.hidden || (sv.shards || 0) < SHARD_PRICE[c.rank] || have >= stonesNeeded(own);
      ex.onclick = () => { const next = exchange(getSave(), id); if (next !== getSave()) { setSave(next); audio?.playSe('se-tap'); render(); draw(); } };
      const note = el('p', 'cs-note', own.awaken >= MAX_AWAKEN ? '覚醒は最大です' : have < need ? `覚醒石があと ${need - have}個 足りません(ガチャで同じキャラが出る・聖晶と交換で手に入ります)` : '覚醒1段階ごとに、全ステータス +6.5%');
      note.classList.toggle('ng', own.awaken < MAX_AWAKEN && have < need);
      box.replaceChildren(cmp, mat, row, ex, note);
      goBtn = { need, have, max: own.awaken >= MAX_AWAKEN };
    };
    let goBtn = null;
    draw();
    openModal({ title: '覚醒', body: box, actions: [
      { label: '覚醒する', primary: true, onClick: () => {
        if (goBtn.max || goBtn.have < goBtn.need) return false;
        const next = awakenTo(getSave(), id, target);
        if (next === getSave()) return false;
        setSave(next); audio?.playSe('se-buff'); render();
        return true;
      } },
      { label: 'キャンセル' },
    ] });
  }

  function render() {
    stopHold();
    const save = getSave();
    if (current && !save.roster[current]) current = null;
    $('roster').classList.toggle('cs-detail', !!current);
    if (current) renderDetail(save); else renderList(save);
  }

  render();
  show('roster');
  return { refresh: render };
}
