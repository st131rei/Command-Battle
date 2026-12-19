import { CHARACTERS } from '../data/characters.js';
import { STAT_KEYS, GROWTH, levelOf, pointsLeft, statsOf, feedCandy, candyToMax, assign, resetPoints, capOf, autoAssign } from '../game/growth.js';
import { MAX_AWAKEN, SHARD_PRICE, awakenTo, exchange, stonesOf, stonesSpent, stonesNeeded } from '../game/awaken.js';
import { powerOf } from '../game/power.js';
import { awakenStone } from './icons.js';
import { openModal, toast } from './modal.js';
import { el, coin } from './dom.js';

// 育成のポップアップ(Lv強化・覚醒・ステータス)。キャラクター強化の画面と、編成・バトル前の長押しの詳細で使う(2026-12-18)
// ctx: { getSave, setSave, audio, onChange }。onChange はセーブが変わったとき・ポップアップを閉じたときに呼ぶ(下の画面を描き直す)
const LABEL = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };

// 押している間くり返す(最初は 400ms 待ち、だんだん速く)。click は使わない。
// fn が false を返す(もう変わらない)・指を離す(画面のどこでも)・描き直しで、くり返しを止める
let holdTimer = null;
export const stopHold = () => { clearTimeout(holdTimer); holdTimer = null; };
if (typeof window !== 'undefined') for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, stopHold);   // テスト(node)では window が無い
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

// ボタンの「!」の印: やれることがあるか
export function growMarks(save, id) {
  const own = save.roster[id], lv = levelOf(own.exp);
  return {
    level: lv.need > 0 && save.candy > 0,
    awaken: own.awaken < MAX_AWAKEN && stonesOf(save, id) >= stonesSpent(own.awaken + 1) - stonesSpent(own.awaken),
    points: pointsLeft(own) > 0,
    levelOff: !lv.need,
    awakenOff: own.awaken >= MAX_AWAKEN,
  };
}

// ---- ステータス: ポイントを −/+(長押しで連続)・おまかせ・振り直し ----
export function openPoints(id, { getSave, setSave, audio, onChange = () => {} }) {
  audio?.playSe('se-tap');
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
    if (setSave(next) === false) return false;
    audio?.playSe('se-tap');
    refresh();
    return assign(next, id, k, d) !== next;
  };
  auto.onclick = () => { const sv = getSave(), next = autoAssign(sv, id); if (next !== sv) { if (setSave(next) === false) return false; audio?.playSe('se-tap'); } refresh(); };
  reset.onclick = () => { const sv = getSave(), next = resetPoints(sv, id); if (next !== sv) { if (setSave(next) === false) return false; audio?.playSe('se-tap'); } refresh(); };
  box.append(head, grid);
  refresh();
  openModal({ title: 'ステータス', body: box, actions: [], onClose: () => { stopHold(); onChange(); } });
}

// ---- Lv強化(飴): 使う数を −/+(長押しで連続)・最大で選ぶ。Lv a ▶ b ----
export function openLevel(id, { getSave, setSave, audio, onChange = () => {} }) {
  audio?.playSe('se-tap');
  const own0 = getSave().roster[id];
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
    num.replaceChildren(coin('飴', qty));
    note.textContent = max === 0
      ? (now.need ? '飴がありません' : 'Lv50 MAX')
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
  openModal({ title: 'Lv強化', body: box, onClose: stopHold, actions: [
    { label: '強化する', primary: true, disabled: max === 0, onClick: () => {
      stopHold();
      const before = levelOf(getSave().roster[id].exp).level;
      const next = feedCandy(getSave(), id, qty);
      if (next === getSave()) return true;
      if (setSave(next) === false) return false; audio?.playSe('se-buff'); onChange();
      const after = levelOf(next.roster[id].exp).level;
      toast(after > before ? `${CHARACTERS[id].name} が Lv ${after} になりました` : `${CHARACTERS[id].name} の経験値 +${qty * GROWTH.expPerCandy}`);
      return true;
    } },
    { label: 'キャンセル' },
  ] });
}

// ---- 覚醒: 段階 a ▶ b、必要な覚醒石。段階を −/+/最大で選ぶ。ここでは砕けない(砕くのは「覚醒石変換」) ----
export function openAwaken(id, { getSave, setSave, audio, onChange = () => {} }) {
  audio?.playSe('se-tap');
  const c = CHARACTERS[id];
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
    ex.onclick = () => { const next = exchange(getSave(), id); if (next !== getSave()) { if (setSave(next) === false) return false; audio?.playSe('se-tap'); onChange(); draw(); } };
    const note = el('p', 'cs-note', own.awaken >= MAX_AWAKEN ? '覚醒は最大です' : have < need ? `覚醒石があと ${need - have}個 必要です` : '');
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
      if (setSave(next) === false) return false; audio?.playSe('se-buff'); onChange();
      toast(`${c.name} が覚醒 ${target} になりました`);
      return true;
    } },
    { label: 'キャンセル' },
  ] });
  modal.buttons[0].disabled = goBtn.max || goBtn.have < goBtn.need;
}
