import { CHARACTERS, ROLE_NAMES, displayName } from '../data/characters.js';
import { DEEP } from '../data/deep.js';
import { STAT_KEYS, GROWTH, levelOf, pointsLeft, statsOf, feedCandy, candyToMax, assign, resetPoints, capOf, autoAssign } from '../game/growth.js';
import { deepOf } from '../game/deep.js';
import { portrait } from './portrait.js';
import { awakenStone, icon, skillIcon } from './icons.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { describeSkill, traitInfo, comboText } from './describe.js';
import { openModal, toast } from './modal.js';
import { powerOf, byPower } from '../game/power.js';
import { MAX_AWAKEN, SHARD_PRICE, awakenTo, exchange, stonesOf, stonesSpent, stonesNeeded } from '../game/awaken.js';
import { $, el } from './dom.js';

// キャラクター強化(2026-12-15 UI 段階②): キャラの一覧 → 詳細(左に絵・レア度・属性、右に Lv・覚醒・深層・ステータス・技と特性)。
// Lv アップと覚醒はポップアップ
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

export function openRoster({ show, getSave, setSave, audio, onDeep = null, start = null, onBack = null, setBack = () => {}, goGacha = null }) {
  let current = start && getSave().roster[start] ? start : null;   // null = 一覧
  let deepOn = true;   // ステータス欄: 深層解放の効果を入れて見るか(ON/OFF で見比べる。2026-12-17)
  const change = next => { if (next !== getSave()) { setSave(next); audio?.playSe('se-tap'); } render(); };

  // ---- 一覧 ----
  function renderList(save) {
    const head = el('div', 'cs-head');
    head.append(el('span', 'cs-count', `手持ち ${byPower(save).length}体`), el('span', 'cs-wallet', `聖晶 ${save.shards || 0}`));
    const grid = el('div', 'cs-grid');
    const ids = byPower(save);
    if (!ids.length) {
      // 空のとき: 文と、ガチャへ進むボタン(2026-12-16 レビュー)
      const e = el('div', 'empty');
      e.append(el('p', null, 'まだキャラがいません。ガチャで仲間を集めましょう'));
      if (goGacha) { const g = el('button', 'n-btn primary', 'ガチャへ'); g.onclick = () => { audio?.playSe('se-tap'); goGacha(); }; e.append(g); }
      grid.append(e);
    }
    for (const id of ids) {
      const c = CHARACTERS[id], own = save.roster[id];
      const b = el('button', `cs-card ${c.rank.toLowerCase()}`);
      const pic = el('span', 'cs-pic');
      pic.append(portrait(unitOf(id), 'face'));
      const info = el('span', 'cs-info');
      info.append(el('span', `rk ${c.rank.toLowerCase()}`, c.rank), el('b', null, c.name), ...(c.limited ? [el('small', 'ltd', '限定')] : []), el('small', null, `Lv${levelOf(own.exp).level}${own.awaken ? `・覚醒${own.awaken}` : ''}`), el('small', 'pw', `戦闘力 ${powerOf(id, own)}`));
      b.append(pic, info, el('span', `cs-role r-${c.role}`, ROLE_NAMES[c.role] ?? ''));
      b.onclick = () => { audio?.playSe('se-tap'); current = id; render(); };
      onLongPress(b, () => showCharDetail(id, getSave().roster[id]));
      grid.append(b);
    }
    $('roster').replaceChildren(head, grid);
  }

  // ---- 詳細(スクロールしない): 左に絵、右に数字・ステータス(見るだけ)・技と特性・ボタン ----
  // ポイントの振り分けは「ステータス」のポップアップで行う
  function renderDetail(save) {
    const ids = byPower(save), at = ids.indexOf(current);
    const c = CHARACTERS[current], own = save.roster[current], lv = levelOf(own.exp);
    const view = onDeep && !deepOn ? { ...own, deep: undefined } : own;   // OFF: 深層解放なし(オンライン対戦の強さ)
    const st = statsOf(current, view);

    // 左: 絵・レア度・属性・名前・前後
    const left = el('div', 'cs-left');
    const pic = el('div', 'cs-big');
    pic.append(portrait(unitOf(current), 'bust'));
    const id0 = current;
    onLongPress(pic, () => showCharDetail(id0, getSave().roster[id0]));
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

    // 右上: Lv・覚醒・深層
    const top = el('div', 'cs-top');
    const big = (label, value, sub, cls = '') => { const d = el('div', `cs-num ${cls}`); d.append(el('span', null, label), el('b', null, value), el('small', null, sub)); return d; };
    top.append(big('Lv', `${lv.level}`, `/${GROWTH.maxLevel}`), big('覚醒', `${own.awaken}`, `/${MAX_AWAKEN}`, 'awk'));
    if (onDeep) top.append(big('深層解放', `${deepOf(own).filter(Boolean).length}`, `/${DEEP.slots}`, 'deep'));

    // ステータス(見るだけ)
    const table = el('div', 'cs-stats n-frame');
    const row = (label, value, cls = '') => { const r = el('div', `cs-st ${cls}`); r.append(el('span', null, label), el('b', null, String(value))); return r; };
    if (onDeep) {
      const tg = el('div', 'cs-st-head cs-deep-tg');
      const b = el('button', `n-btn cs-tg${deepOn ? ' on' : ''}`, `深層解放 ${deepOn ? 'ON' : 'OFF'}`);
      b.setAttribute('aria-pressed', String(deepOn));
      b.onclick = () => { audio?.playSe('se-tap'); deepOn = !deepOn; render(); };
      tg.append(b, el('small', null, deepOn ? '深層解放の効果込み' : 'オンライン対戦での強さ'));
      table.append(tg);
    }
    table.append(row('戦闘力', powerOf(current, view), 'pw'), ...STAT_KEYS.map(k => row(LABEL[k], st[k])));

    // 技と特性のアイコン(押すと説明)
    const kit = el('div', 'cs-kit n-frame');
    const skRow = el('div', 'cs-icons');
    c.skills.forEach((sk, i) => {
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
    for (const t of [c.trait, c.trait2].map(traitInfo).filter(Boolean)) {
      const b = el('button', 'cs-ic tr');
      b.setAttribute('aria-label', t.name);
      b.append(icon('trait'), el('small', null, t.name));
      b.onclick = () => openModal({ title: `特性: ${t.name}`, body: el('p', null, t.text), actions: [{ label: '閉じる', primary: true }] });
      trRow.append(b);
    }
    kit.append(el('div', 'cs-kit-t', '技'), skRow, el('div', 'cs-kit-t', '特性'), trRow);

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
    foot.append(stone,
      act('Lv強化', () => openLevel(), { off: !lv.need, mark: lv.need > 0 && save.candy > 0 }),
      act('覚醒', () => openAwaken(), { off: own.awaken >= MAX_AWAKEN, mark: own.awaken < MAX_AWAKEN && stonesOf(save, current) >= stonesSpent(own.awaken + 1) - stonesSpent(own.awaken) }),
      act('ステータス', () => openPoints(), { mark: pointsLeft(own) > 0 }));
    if (onDeep) foot.append(act('深層解放', () => { audio?.playSe('se-tap'); onDeep(current); }, { cls: 'primary' }));

    const right = el('div', 'cs-right');
    const mid = el('div', 'cs-mid');
    mid.append(table, kit);
    right.append(top, mid, foot);
    $('roster').replaceChildren(left, right);
  }

  // ---- ステータス: ポイントを −/+(長押しで連続)・おまかせ・振り直し ----
  function openPoints() {
    audio?.playSe('se-tap');
    const id = current;
    const box = el('div', 'cs-pts-pop');
    const head = el('div', 'cs-st-head');
    const leftEl = el('b');
    const ptLabel = el('span', 'cs-pts');
    ptLabel.append('残りポイント ', leftEl);
    const pw = el('span', 'cs-pts-pw');
    const auto = el('button', 'n-btn cs-mini', 'おまかせ');
    const reset = el('button', 'n-btn cs-mini', '振り直し');
    head.append(ptLabel, pw, auto, reset);
    const grid = el('div', 'cs-pts-grid');
    const rows = [];
    for (const k of STAT_KEYS) {
      const r = el('div', 'cs-pt');
      const minus = el('button', 'n-btn cs-pm', '−'), plus = el('button', 'n-btn cs-pm', '+'), val = el('b'), sub = el('small');
      holdRepeat(minus, () => step(k, -1));
      holdRepeat(plus, () => step(k, 1));
      rows.push({ k, minus, plus, val, sub });
      const nm = el('span', 'cs-pt-name');
      nm.append(el('span', null, LABEL[k]), sub);
      r.append(nm, val, minus, plus);
      grid.append(r);
    }
    const refresh = () => {
      const sv = getSave(), o = sv.roster[id], stt = statsOf(id, o);
      leftEl.textContent = pointsLeft(o);
      ptLabel.classList.toggle('has', pointsLeft(o) > 0);
      pw.textContent = `戦闘力 ${powerOf(id, o)}`;
      for (const { k, minus, plus, val, sub } of rows) {
        val.textContent = stt[k];
        const n = o.points?.[k] || 0;
        const capped = stt[k] >= Math.round(capOf(id, k) * (1 + GROWTH.awakenBonus * (o.awaken || 0)));
        sub.textContent = `${n ? `+${n}` : ''}${capped ? ' 上限' : ''}`;
        minus.disabled = !(o.points?.[k] > 0);
        plus.disabled = assign(sv, id, k, 1) === sv;
      }
      reset.disabled = STAT_KEYS.every(k => !o.points?.[k]);
      auto.disabled = STAT_KEYS.every(k => assign(sv, id, k, 1) === sv);
    };
    const step = (k, d) => {
      const sv = getSave(), next = assign(sv, id, k, d);
      if (next === sv) return false;
      setSave(next);
      audio?.playSe('se-tap');
      refresh();
      return assign(next, id, k, d) !== next;
    };
    auto.onclick = () => { const sv = getSave(), next = autoAssign(sv, id); if (next !== sv) { setSave(next); audio?.playSe('se-tap'); } refresh(); };
    reset.onclick = () => { const sv = getSave(), next = resetPoints(sv, id); if (next !== sv) { setSave(next); audio?.playSe('se-tap'); } refresh(); };
    box.append(head, grid);
    refresh();
    openModal({ title: 'ステータス', body: box, actions: [], onClose: () => { stopHold(); render(); } });
  }

  // ---- Lv強化(飴): 使う数を −/+(長押しで連続)・最大で選ぶ。Lv a ▶ b ----
  function openLevel() {
    audio?.playSe('se-tap');
    const id = current, own0 = getSave().roster[id];
    const max = Math.min(getSave().candy, candyToMax(own0));
    // 最初に選ぶ数は「次の Lv に届く数」(1個では Lv が変わらず、効き目が無いように見えるので。2026-12-16 レビュー)
    const lv0 = levelOf(own0.exp);
    let qty = max ? Math.min(max, Math.max(1, Math.ceil((lv0.need - lv0.into) / GROWTH.expPerCandy))) : 0;
    const box = el('div', 'cs-pop');
    const cmp = el('div', 'cs-cmp');
    const num = el('b', 'cs-qty');
    const minus = el('button', 'n-btn', '−'), plus = el('button', 'n-btn', '+'), all = el('button', 'n-btn', '最大');
    const note = el('p', 'cs-note');
    const update = () => {
      const now = levelOf(own0.exp), after = levelOf(own0.exp + qty * GROWTH.expPerCandy);
      cmp.replaceChildren(el('span', null, `Lv ${now.level}`), el('i', null, '▶'), el('b', null, `Lv ${after.level}`), el('small', 'cs-gain', `経験値 +${qty * GROWTH.expPerCandy}`));
      num.textContent = `飴 ${qty}個`;
      note.textContent = max === 0
        ? (now.need ? '飴がありません(ガチャ・CPU戦で手に入る)' : 'Lv50(最大)です')
        : `手持ち ${getSave().candy}個${after.need ? `・強化後、Lv ${after.level + 1} まであと ${after.need - after.into}` : '・強化後は最大'}`;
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
      { label: '強化する', primary: true, disabled: max === 0, onClick: () => {
        const before = levelOf(getSave().roster[id].exp).level;
        const next = feedCandy(getSave(), id, qty);
        if (next === getSave()) return true;
        setSave(next); audio?.playSe('se-buff'); render();
        const after = levelOf(next.roster[id].exp).level;
        toast(after > before ? `${CHARACTERS[id].name} が Lv ${after} になりました` : `${CHARACTERS[id].name} の経験値 +${qty * GROWTH.expPerCandy}`);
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
      if (modal) modal.buttons[0].disabled = goBtn.max || have < need;
    };
    let goBtn = null, modal = null;
    draw();
    modal = openModal({ title: '覚醒', body: box, actions: [
      { label: '覚醒する', primary: true, onClick: () => {
        if (goBtn.max || goBtn.have < goBtn.need) return false;
        const next = awakenTo(getSave(), id, target);
        if (next === getSave()) return false;
        setSave(next); audio?.playSe('se-buff'); render();
        toast(`${c.name} が覚醒 ${target} になりました`);
        return true;
      } },
      { label: 'キャンセル' },
    ] });
    modal.buttons[0].disabled = goBtn.max || goBtn.have < goBtn.need;
  }

  function render() {
    stopHold();
    const save = getSave();
    if (current && !save.roster[current]) current = null;
    $('roster').classList.toggle('cs-detail', !!current);
    // 上の帯の「キャラクター強化」の左の矢印: 詳細なら一覧へ、一覧なら強化・編成へ
    setBack(() => { audio?.playSe('se-tap'); if (current) { current = null; render(); } else onBack?.(); });
    if (current) renderDetail(save); else renderList(save);
  }

  show('roster');
  render();
  return { refresh: render };
}
