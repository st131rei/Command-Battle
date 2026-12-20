import { stonesOf } from '../game/awaken.js';
import { CHARACTERS, displayName } from '../data/characters.js';
import { COSMETICS } from '../data/cosmetics.js';
import { eventState, evSave, bossFighter, bossHpLeft, missionStatus, claimMission, claimAll, exchangeItems, exchangeMax, exchange } from '../game/event.js';
import { portrait } from './portrait.js';
import { openModal } from './modal.js';
import { $, el, amountEl } from './dom.js';

// イベント画面(2026-12-16): 強敵の残り HP・挑む・ミッション・交換所
// now: 時刻を返す関数。onChallenge(ev): 強敵戦を始める。onExchange(): ショップの交換所タブを開く
export const fmtLeft = ms => { const h = Math.max(0, Math.floor(ms / 3600000)); return h >= 24 ? `残り ${Math.floor(h / 24)}日 ${h % 24}時間` : `残り ${h}時間 ${Math.max(0, Math.floor(ms / 60000) % 60)}分`; };
const rewardText = r => [r.medals ? `メダル ${r.medals}` : '', r.stones ? `星片 ${r.stones}` : '', r.cosmetic ? `称号「${COSMETICS[r.cosmetic]?.name}」` : ''].filter(Boolean).join('・');

export function drawEvent({ getSave, setSave, audio, now = () => Date.now(), onChallenge, onExchange, canChallenge = () => '' }) {
  const box = $('event');
  const e = eventState(now());
  if (!e) {
    // 開催していない: 今までと同じ一言
    const pic = el('div', 'ev-pic');
    pic.append(portrait({ ...CHARACTERS['ogata-ssr'], charId: 'ogata-ssr' }, 'bust'));
    const bubble = el('div', 'h-bubble ev-bubble');
    bubble.append(el('b', null, 'おがた'), el('p', null, '次のイベントをお楽しみに。飯食ってまってろ。'));
    box.replaceChildren(pic, bubble);
    return;
  }
  const { ev, phase, ends } = e, save = getSave(), st = evSave(save, ev);
  const lv = st.boss.lv, full = bossFighter(ev, lv).stats.hp, left = bossHpLeft(save, ev);
  const boss = CHARACTERS[ev.boss];

  const pic = el('div', 'ev-boss');
  pic.append(portrait({ ...boss, charId: ev.boss }, 'bust'));
  const hp = el('div', 'ev-hp');
  const bar = el('div', 'ev-bar'), fill = el('i');
  fill.style.width = `${Math.max(1, (100 * left) / full)}%`;
  bar.append(fill);
  hp.append(el('div', 'ev-bname', `${boss.variant} ${boss.name}  Lv${lv}`), bar, el('div', 'ev-hpnum', `HP ${left.toLocaleString('ja-JP')} / ${full.toLocaleString('ja-JP')}`));
  pic.append(hp);

  const panel = el('div', 'ev-panel n-frame');
  const details = el('div', 'ev-details');
  details.append(el('div', 'ev-title', ev.name), el('div', 'ev-until', phase === 'open' ? fmtLeft(ends - now()) : `イベントは終了しました。交換所は ${fmtLeft(ends - now())}`));
  if (phase === 'open') details.append(el('p', 'ev-desc', ev.desc));
  details.append(amountEl('div', 'ev-medals', `${ev.medal.name} ${st.medals.toLocaleString('ja-JP')}`));
  const boost = Object.entries(ev.boost).map(([id, b]) => `${displayName(CHARACTERS[id])} +${Math.round(b * 100)}%`).join('・');
  if (phase === 'open') details.append(el('small', 'ev-boost', `メダル特効: ${boost}`));
  const row = el('div', 'ev-btns');
  if (phase === 'open') {
    const go = el('button', 'n-btn primary ev-go', '強敵に挑む');
    const why = canChallenge();
    if (why) { go.disabled = true; details.append(el('small', 'ev-why', why)); }
    go.onclick = () => { audio?.playSe('se-decide'); onChallenge(ev); };
    row.append(go);
  }
  const ready = missionStatus(save, ev).filter(m => m.done && !m.claimed).length;
  const ms = el('button', 'n-btn', 'ミッション');
  if (ready) ms.append(el('span', 'n-badge', String(ready)));
  ms.onclick = () => { audio?.playSe('se-tap'); openMissions(); };
  const ex = el('button', 'n-btn', '交換所');
  ex.onclick = () => { audio?.playSe('se-tap'); onExchange(); };
  row.append(ms, ex);
  details.append(el('small', 'ev-stat', `挑戦 ${st.attempts}回・累計ダメージ ${st.damage.toLocaleString('ja-JP')}`));
  panel.append(details, row);
  box.replaceChildren(pic, panel);

  function openMissions() {
    const list = el('div', 'ev-missions');
    const handle = openModal({ title: 'ミッション', body: list, actions: [
      { label: 'まとめて受け取る', primary: true, onClick: () => { const r = claimAll(getSave(), ev); if (r.count) { if (!setSave(r.save).ok) return false; audio?.playSe('se-buff'); } fill(); return false; } },
      { label: '閉じる', onClick: () => { redraw(); } },
    ], onClose: () => redraw() });
    function fill() {
      const all = missionStatus(getSave(), ev);
      list.replaceChildren(...all.map(m => {
        const r = el('div', 'ev-m' + (m.claimed ? ' is-got' : m.done ? ' is-done' : ''));
        r.append(el('span', 'ev-mt', m.text), el('small', null, `${Math.min(m.progress, m.goal).toLocaleString('ja-JP')}/${m.goal.toLocaleString('ja-JP')}`), amountEl('span', 'ev-mr', rewardText(m.reward)));
        const b = el('button', 'n-btn', m.claimed ? '受取済み' : '受け取る');
        b.disabled = !m.done || m.claimed;
        b.onclick = () => { if (!setSave(claimMission(getSave(), ev, m.id)).ok) return false; audio?.playSe('se-buff'); fill(); };
        r.append(b);
        return r;
      }));
      handle.buttons[0].disabled = !all.some(m => m.done && !m.claimed);
    }
    fill();
  }
  function redraw() { drawEvent({ getSave, setSave, audio, now, onChallenge, onExchange, canChallenge }); }
}

// ショップの「交換所」タブ(イベント開催中と、その後の延長期間だけ)
export function exchangeTab({ deepReady = false, getSave, setSave, audio, now = () => Date.now() }) {
  const e = eventState(now());
  if (!e) return null;
  const { ev } = e;
  const nameOf = x => {
    if (x.kind === 'char') return `${displayName(CHARACTERS[x.target])}(${CHARACTERS[x.target].rank})`;
    if (x.kind === 'stone') return `${displayName(CHARACTERS[x.target])}の覚醒石`;
    if (x.kind === 'cosmetic') return `${{ title: '称号', bg: '背景', mat: 'プレイマット' }[COSMETICS[x.target].kind]}「${COSMETICS[x.target].name}」`;
    return { candy: `飴 ${x.amount}`, stones: `星片 ${x.amount}`, shards: `聖晶 ${x.amount}`, drops: `深層の雫 ${x.amount}` }[x.kind];
  };
  return {
    id: 'exchange', name: '交換所',
    render(box, rerender) {
      const st = evSave(getSave(), ev);
      const head = el('div', 'sh-ex-head');
      head.append(amountEl('b', null, `${ev.medal.name} ${st.medals.toLocaleString('ja-JP')}`));
      if (e.phase === 'shop') head.append(el('small', null, 'イベントは終了しました'));
      const list = el('div', 'sh-ex-list');
      for (const x of exchangeItems(getSave(), ev)) {
        if (!deepReady && x.kind === 'drops') continue;
        const r = el('div', 'sh-ex' + (x.left ? '' : ' none'));
        r.append(amountEl('span', 'sh-ex-nm', nameOf(x)), Number.isFinite(x.left) ? el('small', null, `残り ${x.left}/${x.limit}`) : '', amountEl('b', null, `メダル ${x.price}`));
        const b = el('button', 'n-btn', x.left ? '交換' : '交換済み');
        b.disabled = !x.left || st.medals < x.price;
        b.onclick = () => {
          const max = exchangeMax(x, st.medals);
          const picker = exchangePicker(x, nameOf(x), getSave(), st.medals, max);
          openModal({ title: '交換所', body: picker.body, actions: [
            { label: '交換する', primary: true, onClick: () => {
              const next = exchange(getSave(), ev, x.id, now(), picker.count());
              if (next !== getSave()) { if (!setSave(next).ok) return false; audio?.playSe('se-buff'); }
              rerender();
            } },
            { label: 'キャンセル' },
          ] });
        };
        r.append(b);
        list.append(r);
      }
      box.replaceChildren(head, list);
    },
  };
}

function exchangePicker(x, name, save, medals, max) {
  const body = el('div', 'ex-picker');
  const item = el('div', 'ex-item');
  if (x.kind === 'char' || x.kind === 'stone') {
    item.append(portrait({ ...CHARACTERS[x.target], charId: x.target }, 'face'));
  } else if (x.kind === 'cosmetic') {
    const c = COSMETICS[x.target];
    const sample = el('div', 'sh-sample' + (c.kind === 'title' ? ' title' : ''));
    if (c.kind === 'title') sample.textContent = c.text;
    else sample.style.background = c.css;
    item.append(sample);
  }
  const label = amountEl('b', null, name);
  const icon = label.querySelector('img');
  if (icon) {
    item.append(icon);
    label.textContent = name;
  }
  item.append(label);
  const controls = el('div', 'ex-controls');
  const [reset, minus, plus, all] = ['リセット', '−', '+', '最大'].map(label => el('button', 'n-btn', label));
  const value = el('b');
  controls.append(reset, minus, value, plus, all);
  body.append(el('div', null, '以下のアイテムを交換しますか?'), item, controls);

  let count = 1;
  function balance(label, before, delta) {
    const row = el('div', 'ex-balance');
    const after = el('b');
    row.append(label, el('span', null, before.toLocaleString('ja-JP')), '▶', after);
    body.append(row);
    return () => { after.textContent = (before + delta * count).toLocaleString('ja-JP'); };
  }
  const owned = x.kind === 'stone' ? balance('所持数', stonesOf(save, x.target), 1)
    : x.amount ? balance('所持数', save[x.kind] || 0, x.amount) : null;
  const cost = balance('メダル', medals, -x.price);
  function select(n) {
    count = Math.max(1, Math.min(max, n));
    value.textContent = `${count} / ${max}`;
    reset.disabled = minus.disabled = count === 1;
    all.disabled = plus.disabled = count === max;
    owned?.();
    cost();
  }
  reset.onclick = () => select(1);
  all.onclick = () => select(max);
  for (const [button, step] of [[minus, -1], [plus, 1]]) {
    let timer, repeated;
    button.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary) return;
      button.setPointerCapture(e.pointerId);
      repeated = false;
      timer = setTimeout(function repeat() {
        if (!button.isConnected || button.disabled) return;
        repeated = true;
        select(count + step);
        timer = setTimeout(repeat, 85);
      }, 400);
    };
    button.onlostpointercapture = () => clearTimeout(timer);
    button.onclick = e => { if (!repeated || !e.detail) select(count + step); };
  }
  select(1);
  return { body, count: () => count };
}
