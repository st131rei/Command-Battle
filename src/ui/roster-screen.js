import { CHARACTERS } from '../data/characters.js';
import { STAT_KEYS, GROWTH, levelOf, pointsLeft, statsOf, feedCandy, candyToMax, assign, resetPoints, capOf, autoAssign } from '../game/growth.js';
import { portrait } from './portrait.js';
import { awakenStone } from './icons.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { powerOf, byPower } from '../game/power.js';
import { MAX_AWAKEN, SHARD_PER_STONE, SHARD_PRICE, awaken, awakenCost, crush, exchange, stonesOf } from '../game/awaken.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const LABEL = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '素早さ', foc: '集中' };

// 戦闘力の高い順
const sorted = byPower;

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

const unitOf = id => ({ ...CHARACTERS[id], charId: id });

export function openRoster({ show, getSave, setSave, audio, onDeep = null, start = null }) {
  let current = (start && getSave().roster[start] ? start : sorted(getSave())[0]) || null;
  let qty = 1;   // 飴を使う数(キャラを変えたら 1 に戻す)
  const change = next => { if (next !== getSave()) { setSave(next); audio?.playSe('se-tap'); } render(); };

  function renderList(save) {
    $('roster-candy').textContent = save.candy;
    $('roster-shards').textContent = save.shards || 0;
    $('roster-items').replaceChildren(...sorted(save).map(id => {
      const c = CHARACTERS[id], own = save.roster[id];
      const b = el('button', 'roster-item' + (id === current ? ' on' : ''));
      const left = el('span', 'ri-name');
      left.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank), el('span', null, c.name));
      b.append(portrait(unitOf(id), 'face'), left, el('span', 'sub', `Lv${levelOf(own.exp).level}${own.awaken ? ` 覚醒${own.awaken}` : ''}`), el('span', 'pw', `戦闘力 ${powerOf(id, own)}`));
      b.onclick = () => { if (current !== id) qty = 1; current = id; render(); };
      onLongPress(b, () => showCharDetail(id, getSave().roster[id]));
      return b;
    }));
  }

  function renderDetail(save) {
    const box = $('roster-detail');
    if (!current || !save.roster[current]) { box.replaceChildren(el('p', 'empty', 'まだキャラがいません。ガチャで仲間を集めましょう')); return; }
    const c = CHARACTERS[current], own = save.roster[current];
    const lv = levelOf(own.exp);
    const h = el('h2');
    h.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank + ' '), document.createTextNode(c.name));
    const line = el('div', 'rd-line');
    const pwEl = el('span', 'pw');
    line.append(
      el('span', null, `Lv ${lv.level}${lv.need ? '' : '(最大)'}`),
      el('span', null, `覚醒 ${own.awaken}/${MAX_AWAKEN}`),
      pwEl,
    );
    // 持ち物の帯(2026-12-14): 残りポイント・覚醒石・飴・聖晶をひと目で。スクロールしても上に残る
    const chips = el('div', 'rd-chips');
    const chip = (cls, label) => { const c = el('div', 'rd-chip ' + cls); const b = el('b'); c.append(el('span', null, label), b); chips.append(c); return b; };
    const leftEl = chip('pt', '残りポイント');
    chip('stone', '覚醒石').textContent = stonesOf(save, current);
    chip('candy', '飴').textContent = save.candy;
    chip('shard', '聖晶').textContent = save.shards || 0;
    const head = el('div', 'rd-top');
    head.append(h, chips);
    // 経験値のゲージ: 最大 Lv では出さない、それ以外は常に出す
    // 「次の Lv まで [ゲージ] 10/250」を1行で出す(ゲージだけだと空いた隙間に見えるので、文字と並べる)
    let bar = null;
    if (lv.need) {
      bar = el('div', 'rd-exp');
      const track = el('div', 'rd-bar'), fill = el('i');
      fill.style.width = `${Math.max(2, (100 * lv.into) / lv.need)}%`;
      track.append(fill);
      bar.append(el('span', null, `次の Lv${lv.level + 1} まで`), track, el('span', null, `${lv.into}/${lv.need}`));
    }
    const stats = el('div', 'rd-stats');
    const rows = [];
    const reset = el('button', null, '振り直し');
    const auto = el('button', 'rd-auto', 'おまかせ');   // 残りのポイントを、戦闘力が一番上がる順に振る
    // ポイントの −/+ は長押しで連続。押している間は画面を作り直さず、数字とボタンだけ書き換える
    const refresh = () => {
      const sv = getSave(), o = sv.roster[current], stt = statsOf(current, o);
      pwEl.textContent = `戦闘力 ${powerOf(current, o)}`;
      leftEl.textContent = pointsLeft(o);
      leftEl.parentElement.classList.toggle('has', pointsLeft(o) > 0);
      for (const { k, minus, plus, val, sub } of rows) {
        val.textContent = stt[k];
        const n = o.points?.[k] || 0;
        sub.textContent = `振った ${n}${stt[k] >= Math.round(capOf(current, k) * (1 + GROWTH.awakenBonus * (o.awaken || 0))) ? '・上限' : ''}`;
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
    for (const k of STAT_KEYS) {
      const row = el('div', 'rd-stat');
      const minus = el('button', null, '−'), plus = el('button', null, '+'), val = el('b'), sub = el('small');
      holdRepeat(minus, () => step(k, -1));
      holdRepeat(plus, () => step(k, 1));
      rows.push({ k, minus, plus, val, sub });
      const name = el('div', 'rs-name');
      name.append(el('span', null, LABEL[k]), sub);
      row.append(name, minus, val, plus);
      stats.append(row);
    }
    refresh();
    reset.onclick = () => change(resetPoints(getSave(), current));
    auto.onclick = () => change(autoAssign(getSave(), current));
    const sec = (title, ...body) => { const d = el('section', 'rd-sec'); const t = el('div', 'rd-sec-title'); t.append(...(Array.isArray(title) ? title : [el('span', null, title)])); d.append(t, ...body); return d; };
    const main = el('div', 'rd-main');
    main.append(head,
      sec([el('span', null, 'ステータス(ポイントを振る・長押しで連続)'), auto, reset], stats),
      sec('レベル', ...[line, bar, candyBox(save, own)].filter(Boolean)),
      sec('覚醒', awakenBox(save, own)));
    if (onDeep) {   // 深層解放(公開まで出さない)
      const go = el('button', 'primary', '深層解放へ');
      const id = current;
      go.onclick = () => { audio?.playSe('se-tap'); onDeep(id); };
      main.append(sec('深層解放', go));
    }
    const pic = el('div', 'rd-pic');
    pic.append(portrait(unitOf(current), 'bust'));
    const id = current;
    onLongPress(pic, () => showCharDetail(id, getSave().roster[id]));
    box.replaceChildren(pic, main);
  }

  // 覚醒: 覚醒石で覚醒する / 石を砕いて聖晶にする / 聖晶で石と交換する
  function awakenBox(save, own) {
    const c = CHARACTERS[current], have = stonesOf(save, current), cost = awakenCost(own);
    const wrap = el('div', 'rd-awaken');
    const info = el('span', 'aw-info', `覚醒石 ${have}個`);
    info.prepend(awakenStone(current));
    const up = el('button', 'primary', cost == null ? '覚醒 最大' : `覚醒する(覚醒石 ${cost}個)`);
    up.disabled = cost == null || have < cost;
    up.onclick = () => { const next = awaken(getSave(), current); if (next !== getSave()) { setSave(next); audio?.playSe('se-buff'); render(); } };
    const br = el('button', null, `砕く → 聖晶 ${SHARD_PER_STONE[c.rank]}`);
    br.disabled = have < 1;
    br.onclick = () => { if (confirm(`${c.name}(${c.rank})の覚醒石を1個砕いて、聖晶 ${SHARD_PER_STONE[c.rank]} にしますか？ 元には戻せません`)) change(crush(getSave(), current, 1)); };
    const ex = el('button', null, `聖晶 ${SHARD_PRICE[c.rank]} で覚醒石と交換`);
    ex.disabled = (save.shards || 0) < SHARD_PRICE[c.rank];
    ex.onclick = () => change(exchange(getSave(), current));
    wrap.append(info, up, br, ex);
    return wrap;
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
    holdRepeat(minus, () => { if (qty <= 1) return false; qty--; update(); return qty > 1; });
    holdRepeat(plus, () => { if (qty >= max) return false; qty++; update(); return qty < max; });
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
    stopHold();
    const save = getSave();
    if (current && !save.roster[current]) current = sorted(save)[0] || null;
    renderList(save);
    renderDetail(save);
  }

  render();
  show('roster');
  return { refresh: render };
}
