import { CHARACTERS } from '../data/characters.js';
import { DEEP, DEEP_KIND_NAMES, DEEP_STAT_NAMES, DEEP_STAT_SHORT, RANKS } from '../data/deep.js';
import { deepOf, isSpecial, unlockCost, rerollCost, unlockTile, rerollTile, rerollUntil, rerollsAffordable } from '../game/deep.js';
import { portrait } from './portrait.js';
import { openModal } from './modal.js';
import { $, el } from './dom.js';

// 深層解放の画面(2026-12-15)。中央にキャラ、周りに 10 マス。右の欄で選んだマスを解放・引き直し・まとめて引く
const KINDS = Object.keys(DEEP.kinds);
const pct = x => `${Math.round(x * 1000) / 10}%`;
// マスの効果の文
export function tileText(tile, slot) {
  if (!tile) return isSpecial(slot) ? '特別なマス(戦い方の効果)' : '普通のマス(ステータス1つ)';
  if (!isSpecial(slot)) return `${DEEP_STAT_NAMES[tile.stat]} +${pct(DEEP.statPct[tile.rank])}`;
  const v = DEEP.kinds[tile.kind][tile.rank];
  return `${DEEP_KIND_NAMES[tile.kind]} ${tile.kind === 'dmgDown' ? '-' : '+'}${pct(v)}`;
}

export function openDeep({ show, getSave, setSave, audio, charId, onBack }) {
  let slot = 0;
  const rng = Math.random;
  // 押した直後(画面を描き直した直後)の 2 回目の押しは無視する(解放のすぐ後に引き直しを押してしまわないように)
  let quietUntil = 0;
  const quiet = () => Date.now() < quietUntil;

  function commit(next, se = 'se-buff') {
    if (next === getSave()) return false;
    quietUntil = Date.now() + 400;
    setSave(next); audio?.playSe(se); render(); return true;
  }

  function ring(save) {
    const deep = deepOf(save.roster[charId]);
    const box = el('div', 'dp-ring');
    const pic = el('div', 'dp-core');
    pic.append(portrait({ ...CHARACTERS[charId], charId }, 'bust'));
    box.append(pic);
    deep.forEach((t, i) => {
      // 普通のマス 8 個を円に、特別な 2 個は左右に
      const special = isSpecial(i);
      const ang = special ? (i === DEEP.special[0] ? Math.PI : 0) : (-Math.PI / 2) + (i + 0.5) * (2 * Math.PI / 8);
      const r = special ? 49 : 38;   // 特別なマスは外側に(隣の普通のマスに重ならないように)
      const b = el('button', `dp-tile${special ? ' sp' : ''}${t ? ` on ${t.rank}` : ''}${i === slot ? ' sel' : ''}`);
      b.style.left = `${50 + r * Math.cos(ang)}%`;
      b.style.top = `${50 + r * Math.sin(ang) * 1.0}%`;
      b.setAttribute('aria-label', `マス${i + 1}: ${t ? `${t.rank} ${tileText(t, i)}` : '未解放'}`);
      const label = el('span', null, t ? t.rank : special ? '◆' : '・');
      if (t && !special) label.append(el('br'), DEEP_STAT_SHORT[t.stat]);
      b.append(label);
      b.onclick = () => { slot = i; audio?.playSe('se-tap'); render(); };
      box.append(b);
    });
    return box;
  }

  function side(save) {
    const own = save.roster[charId], tile = deepOf(own)[slot];
    const wrap = el('div', 'dp-side n-frame');
    const title = el('div', 'dp-sec', '解放内容');
    const body = el('div', 'dp-effect');
    body.append(el('b', `dp-rank ${tile ? tile.rank : ''}`, tile ? tile.rank : '未解放'), el('span', null, tileText(tile, slot)));
    const need = el('div', 'dp-sec', '必要なもの');
    const cost = el('div', 'dp-cost');
    const drops = save.drops || 0, candy = save.candy || 0;
    if (!tile) cost.append(el('span', null, `深層の雫 ${unlockCost(slot)}個(手持ち ${drops} → ${Math.max(0, drops - unlockCost(slot))})`));
    else cost.append(el('span', null, `引き直し 1回: 飴 ${rerollCost(slot)}個(手持ち ${candy})`));
    const btns = el('div', 'dp-btns');
    if (!tile) {
      const u = el('button', 'n-btn primary', '解放する');
      u.disabled = drops < unlockCost(slot);
      u.onclick = () => { if (!quiet()) commit(unlockTile(getSave(), charId, slot, rng)); };
      btns.append(u);
      if (drops < unlockCost(slot)) cost.append(el('small', 'dp-warn', '深層の雫が足りません(高難度コンテンツで手に入ります)'));
    } else {
      const one = el('button', 'n-btn', '引き直す');
      one.disabled = candy < rerollCost(slot);
      one.onclick = () => {
        if (quiet()) return;
        const go = () => commit(rerollTile(getSave(), charId, slot, rng));
        if (tile.rank === 'R') { go(); return; }
        const p = el('p', null, `今の効果「${tile.rank} ${tileText(tile, slot)}」は消えて、新しい結果に置き換わります。飴 ${rerollCost(slot)}個を使いますか？`);
        openModal({ title: '引き直し', body: p, actions: [{ label: '引き直す', primary: true, onClick: go }, { label: 'キャンセル' }] });
      };
      const many = el('button', 'n-btn primary', 'まとめて引く');
      many.disabled = candy < rerollCost(slot);
      many.onclick = () => { if (!quiet()) bulk(); };
      btns.append(one, many);
    }
    wrap.append(title, body, need, cost, btns);
    return wrap;
  }

  // まとめて引く: 止める条件(レアリティ かつ 種類)と最大回数
  function bulk() {
    const save = getSave(), special = isSpecial(slot);
    const ranks = new Set(['SSR']), kinds = new Set(KINDS), stats = new Set();
    const cap = rerollsAffordable(save, slot);
    let max = Math.min(10, cap);
    const box = el('div', 'dp-bulk');
    box.append(el('p', 'dp-note', `選んだ「レアリティ」と「${special ? '効果' : 'ステータス'}」の両方に合う結果が出たら止まります。${special ? '' : 'ステータスを1つも選ばなければ、どのステータスでも止まります。'}使う飴は、引いた回数分だけです。`));
    const now = deepOf(save.roster[charId])[slot];
    if (now && now.rank !== 'R') box.append(el('p', 'dp-warn', `今の効果「${now.rank} ${tileText(now, slot)}」は、1回目で消えます。条件に合わなければ、最後に出た結果になります。`));
    const checks = (label, values, set, name) => {
      const row = el('div', 'dp-checks');
      row.append(el('span', 'dp-cl', label));
      for (const v of values) {
        const l = el('label', 'dp-check');
        const c = el('input'); c.type = 'checkbox'; c.checked = set.has(v);
        c.onchange = () => { if (c.checked) set.add(v); else set.delete(v); };
        l.append(c, el('span', null, name(v)));
        row.append(l);
      }
      return row;
    };
    box.append(checks('レアリティ', RANKS, ranks, v => v));
    if (special) box.append(checks('効果', KINDS, kinds, v => DEEP_KIND_NAMES[v]));
    else box.append(checks('ステータス', DEEP.STATS, stats, v => DEEP_STAT_NAMES[v]));
    const cnt = el('div', 'dp-count');
    const minus = el('button', 'n-btn', '−'), plus = el('button', 'n-btn', '+'), all = el('button', 'n-btn', '最大'), num = el('b');
    const upd = () => { num.textContent = `最大 ${max}回 / 飴 ${max * rerollCost(slot)}個まで`; minus.disabled = max <= 1; plus.disabled = all.disabled = max >= cap; };
    minus.onclick = () => { max = Math.max(1, max - 1); upd(); };
    plus.onclick = () => { max = Math.min(cap, max + 1); upd(); };
    all.onclick = () => { max = cap; upd(); };
    cnt.append(minus, num, plus, all);
    box.append(cnt);
    const warn = el('p', 'dp-warn');
    box.append(warn);
    upd();
    openModal({ title: 'まとめて引く', body: box, actions: [
      { label: '引く', primary: true, onClick: () => {
        if (!ranks.size || (special && !kinds.size)) { warn.textContent = special ? 'レアリティと効果を1つ以上選んでください' : 'レアリティを1つ以上選んでください'; return false; }
        const r = rerollUntil(getSave(), charId, slot, rng, { ranks: [...ranks], kinds: [...kinds], stats: [...stats], max });
        if (!r.tries) return true;
        setSave(r.save); audio?.playSe(r.hit ? 'se-buff' : 'se-tap'); render();
        const t = deepOf(r.save.roster[charId])[slot];
        const p = el('p', null, `${r.tries}回引きました(飴 ${r.tries * rerollCost(slot)}個)。${r.hit ? '条件に合う結果が出ました' : '条件に合う結果は出ませんでした'}: ${t.rank} ${tileText(t, slot)}`);
        setTimeout(() => openModal({ title: '結果', body: p, actions: [{ label: 'OK', primary: true }] }), 0);
        return true;
      } },
      { label: 'キャンセル' },
    ] });
  }

  function rates() {
    const box = el('div', 'dp-rates');
    box.append(el('p', 'dp-note', '解放したとき・引き直したときに、下の確率で効果が決まります。1回ごとに独立して決まります。'));
    const t1 = el('table', 'dp-table');
    t1.innerHTML = '<tr><th>レアリティ</th><th>確率</th></tr>';
    for (const r of RANKS) { const tr = el('tr'); tr.append(el('td', null, r), el('td', null, pct(DEEP.rates[r]))); t1.append(tr); }
    const t2 = el('table', 'dp-table');
    t2.innerHTML = '<tr><th>普通のマス</th><th>R</th><th>SR</th><th>SSR</th></tr>';
    const row = (name, vals) => { const tr = el('tr'); tr.append(el('td', null, name), ...vals.map(v => el('td', null, v))); return tr; };
    t2.append(row('ステータス1つ(HP・MP・攻撃・防御・素早さ・集中から等確率)', RANKS.map(r => `+${pct(DEEP.statPct[r])}`)));
    const t3 = el('table', 'dp-table');
    t3.innerHTML = `<tr><th>特別なマス(種類は ${KINDS.length} つから同じ確率)</th><th>R</th><th>SR</th><th>SSR</th></tr>`;
    for (const k of KINDS) t3.append(row(DEEP_KIND_NAMES[k], RANKS.map(r => `${k === 'dmgDown' ? '-' : '+'}${pct(DEEP.kinds[k][r])}`)));
    const cost = el('p', 'dp-note', `解放: 普通のマス 深層の雫 ${DEEP.cost.normal.unlock}個・特別なマス ${DEEP.cost.special.unlock}個 / 引き直し: 普通のマス 飴 ${DEEP.cost.normal.reroll}個・特別なマス ${DEEP.cost.special.reroll}個`);
    const online = el('p', 'dp-note', '深層解放の効果は CPU戦・イベントで使えます。オンライン対戦(フレンド戦・フレンドの防衛編成との対戦を含む)では使われません');
    box.append(t1, t2, t3, cost, online);
    openModal({ title: 'くじの中身', body: box, actions: [{ label: '閉じる', primary: true }] });
  }

  function render() {
    const save = getSave();
    if (!save.roster[charId]) { onBack(); return; }
    const deep = deepOf(save.roster[charId]);
    const head = el('div', 'dp-head');
    const back = el('button', 'n-btn dp-back', 'もどる');
    back.onclick = () => { audio?.playSe('se-tap'); onBack(); };
    head.append(back, el('b', 'dp-name', `${CHARACTERS[charId].name}(${CHARACTERS[charId].rank})`),
      el('span', 'n-tag', `解放 ${deep.filter(Boolean).length}/${DEEP.slots}`), el('span', 'dp-drops', `深層の雫 ${save.drops || 0}`));
    const info = el('button', 'n-btn dp-info', 'くじの中身');
    info.onclick = rates;
    head.append(info);
    const body = el('div', 'dp-body');
    body.append(ring(save), side(save));
    $('deep').replaceChildren(head, body, el('p', 'dp-note', 'オンライン対戦(フレンド戦を含む)では深層解放の効果は使われません'));
  }

  show('deep');
  render();
}
