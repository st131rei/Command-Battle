import { eventBlocks } from './rulebook.js';
import { BALANCE } from '../data/balance.js';
import { stonesOf } from '../game/awaken.js';
import { CHARACTERS, displayName } from '../data/characters.js';
import { COSMETICS } from '../data/cosmetics.js';
import { eventState, eventStates, putEv, evSave, bossFighter, bossHpLeft, visibleMissions, claimMission, claimAll, visibleExchange, exchangeMax, exchangeCost, exchange } from '../game/event.js';
import { portrait } from './portrait.js';
import { openModal } from './modal.js';
import { $, el, amountEl } from './dom.js';
import { raidOptions, raidBoss, commonStatus, claimCommon, rankRows, rankOf, rankReward } from '../game/raid.js';
import { itemsText } from '../game/tickets.js';
import { fetchKills, fetchRaid, fetchRanking } from './raid-net.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { lookView, lookThumb, openLook } from './look-preview.js';

// イベント画面(2026-12-16): 強敵の残り HP・挑む・ミッション・交換所
// now: 時刻を返す関数。onChallenge(ev): 強敵戦を始める。onExchange(): ショップの交換所タブを開く
export const fmtLeft = ms => { const h = Math.max(0, Math.floor(ms / 3600000)); return h >= 24 ? `残り ${Math.floor(h / 24)}日 ${h % 24}時間` : `残り ${h}時間 ${Math.max(0, Math.floor(ms / 60000) % 60)}分`; };
const rewardText = r => [r.medals ? `メダル ${r.medals}` : '', r.stones ? `星片 ${r.stones}` : '', r.cosmetic ? `称号「${COSMETICS[r.cosmetic]?.name}」` : ''].filter(Boolean).join('・');

export function drawEvent({ getSave, setSave, audio, now = () => Date.now(), onChallenge, onExchange, canChallenge = () => '', onHold = null }) {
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
  if (e.ev.kind === 'raid') return drawRaid({ getSave, setSave, audio, now, onChallenge, onExchange, canChallenge, onHold }, e);
  const { ev } = e, save = getSave(), st = evSave(save, ev);
  const lv = st.boss.lv, full = bossFighter(ev, lv).stats.hp, left = bossHpLeft(save, ev);
  const redraw = () => drawEvent({ getSave, setSave, audio, now, onChallenge, onExchange, canChallenge, onHold });
  const { name, fill, num } = eventPanel({ e, save, now, audio, canChallenge, onChallenge, onExchange, goLabel: '強敵に挑む',
    openMissions: () => missionsModal({ getSave, setSave, audio, ev, redraw }),
    stat: `挑戦 ${st.attempts}回・累計ダメージ ${st.damage.toLocaleString('ja-JP')}` });
  name.textContent += `  Lv${lv}`;
  fill.style.width = `${Math.max(1, (100 * left) / full)}%`;
  num.textContent = `HP ${left.toLocaleString('ja-JP')} / ${full.toLocaleString('ja-JP')}`;
}

// 強敵戦とレイドで同じ画面: ボスの絵と HP バー・イベント名・残り時間・メダル・特効・挑む・ミッション・交換所
// extra: ミッションと交換所のあいだに足すボタン。戻り値の name・fill・num(ボスの名前・HP バー・HP の数)は呼ぶ側で埋める
function eventPanel({ e, save, now, audio, canChallenge, onChallenge, onExchange, goLabel, openMissions, stat, extra = [] }) {
  const { ev, phase, ends } = e, st = evSave(save, ev);
  const boss = CHARACTERS[ev.boss];
  const pic = el('div', 'ev-boss');
  pic.append(portrait({ ...boss, charId: ev.boss }, 'bust'));
  const hp = el('div', 'ev-hp');
  const name = el('div', 'ev-bname', `${boss.variant} ${boss.name}`);
  const bar = el('div', 'ev-bar'), fill = el('i');
  bar.append(fill);
  const num = el('div', 'ev-hpnum');
  hp.append(name, bar, num);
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
    const go = el('button', 'n-btn primary ev-go', goLabel);
    const why = canChallenge();
    if (why) { go.disabled = true; details.append(el('small', 'ev-why', why)); }
    go.onclick = () => { audio?.playSe('se-decide'); onChallenge(ev); };
    row.append(go);
  }
  const ready = visibleMissions(save, ev).filter(m => m.done).length;
  const ms = el('button', 'n-btn', 'ミッション');
  if (ready) ms.append(el('span', 'n-badge', String(ready)));
  ms.onclick = () => { audio?.playSe('se-tap'); openMissions(); };
  const ex = el('button', 'n-btn', '交換所');
  ex.onclick = () => { audio?.playSe('se-tap'); onExchange(); };
  row.append(ms, ...extra, ex);
  details.append(el('small', 'ev-stat', stat));
  panel.append(details, row);
  $('event').replaceChildren(pic, panel);
  return { name, fill, num, details };
}

function missionsModal({ getSave, setSave, audio, ev, redraw }) {
  {
    const list = el('div', 'ev-missions');
    const handle = openModal({ title: 'ミッション', body: list, actions: [
      { label: 'まとめて受け取る', primary: true, onClick: () => { const r = claimAll(getSave(), ev); if (r.count) { if (!setSave(r.save).ok) return false; audio?.playSe('se-buff'); } fill(); return false; } },
      { label: '閉じる', onClick: () => { redraw(); } },
    ], onClose: () => redraw() });
    function fill() {
      const all = visibleMissions(getSave(), ev);
      list.replaceChildren(...all.map(m => {
        const r = el('div', 'ev-m' + (m.done ? ' is-done' : ''));
        r.append(el('span', 'ev-mt', m.text), el('small', null, `${Math.min(m.progress, m.goal).toLocaleString('ja-JP')}/${m.goal.toLocaleString('ja-JP')}`), amountEl('span', 'ev-mr', rewardText(m.reward)));
        const b = el('button', 'n-btn', '受け取る');
        b.disabled = !m.done;
        b.onclick = () => { if (!setSave(claimMission(getSave(), ev, m.id)).ok) return false; audio?.playSe('se-buff'); fill(); };
        r.append(b);
        return r;
      }));
      if (!all.length) list.append('すべて受け取りました');
      handle.buttons[0].disabled = !all.some(m => m.done);
    }
    fill();
  }
}

export function showRaidGuide(ev, onClose = null) {
  const body = el('div', 'ev-guide');
  for (const { h, p } of eventBlocks(ev)) {
    const list = el('ul');
    list.append(...p.map(line => el('li', null, line)));
    body.append(el('b', null, h), list);
  }
  openModal({ title: '遊び方', body, onClose, actions: [{ label: '閉じる', onClick: onClose }] });
}

// みんなで倒すレイド(2026-12-25): 全員で削る残り HP・みんなの報酬・ランキング
// onChallenge(ev, total): 挑む。onHold(row): ランキングの行の長押し(プロフィール)
function drawRaid({ getSave, setSave, audio, now, onChallenge, onExchange, canChallenge, onHold }, e) {
  const box = $('event');
  const { ev } = e, save = getSave(), st = evSave(save, ev);
  const boss = CHARACTERS[ev.boss];
  const redraw = () => drawEvent({ getSave, setSave, audio, now, onChallenge, onExchange, canChallenge, onHold });
  let total = null;   // サーバーの合計(表示の残り HP には、まだ送れていない自分の分も足す)
  let loading = true, onLoaded = null;   // 読み終わったら、開いている「みんなの報酬」を描き直す

  const cm = el('button', 'n-btn', 'みんなの報酬');
  cm.onclick = () => { audio?.playSe('se-tap'); commonModal(); };
  const rk = el('button', 'n-btn', 'ランキング');
  rk.onclick = () => { audio?.playSe('se-tap'); rankingModal(); };
  const { name, fill, num, details } = eventPanel({ e, save, now, audio, canChallenge, onChallenge, onExchange, goLabel: 'ボスに挑む',
    openMissions: () => missionsModal({ getSave, setSave, audio, ev, redraw }), extra: [cm, rk],
    stat: `挑戦 ${st.attempts}回・ボスへの累計ダメージ ${st.raidDamage.toLocaleString('ja-JP')}` });
  num.textContent = '読み込み中…';

  const help = el('button', 'n-btn', '遊び方');
  help.onclick = () => showRaidGuide(ev);
  const head = el('div', 'ev-weakness');
  const weakness = el('b');
  head.append(weakness, help);
  details.prepend(head);
  if (!st.guideSeen) {
    showRaidGuide(ev);
    setSave(putEv(save, ev, { ...st, guideSeen: true }));
  }

  fetchRaid(ev).then(r => {
    loading = false;
    if (r) total = r.total;   // みんなの報酬はサーバーで足された分だけで見る
    onLoaded?.();
    if (!box.contains(num)) return;
    if (!r) { num.textContent = '読み込めませんでした'; return; }
    const { lv, full, left } = raidBoss(ev, total + evSave(getSave(), ev).pendingDamage);
    name.textContent = `${boss.variant} ${boss.name}  Lv${lv}`;
    fill.style.width = `${Math.max(1, (100 * left) / full)}%`;
    // 残りが少ないときは、とどめ(ボーナスあり)を狙えると知らせる(2026-12-30)
    const chance = left <= full * 0.05;
    num.textContent = `${chance ? 'とどめのチャンス！ 残りHP' : 'みんなで削った残りHP'} ${left.toLocaleString('ja-JP')} / ${full.toLocaleString('ja-JP')}`;
    num.classList.toggle('chance', chance);
    weakness.textContent = `弱点: ${raidOptions(ev, lv).weakness} ×${BALANCE.raid.weakness}`;
    const n = commonStatus(getSave(), ev, total).filter(c => c.done && !c.claimed).length;
    if (n) cm.append(el('span', 'n-badge', String(n)));
  });

  function commonModal() {
    const list = el('div', 'ev-missions');
    openModal({ title: 'みんなの報酬', body: list, actions: [{ label: '閉じる' }], onClose: () => { onLoaded = null; redraw(); } });
    onLoaded = draw;
    function draw() {
      if (total == null) { list.textContent = loading ? '読み込み中…' : '読み込めませんでした'; return; }
      list.replaceChildren(...commonStatus(getSave(), ev, total).map(c => {
        const r = el('div', 'ev-m' + (c.done ? ' is-done' : '') + (c.claimed ? ' is-got' : ''));
        r.append(el('span', 'ev-mt', `Lv${c.lv} を倒す`), el('small', null, ''), amountEl('span', 'ev-mr', itemsText(c)));
        const b = el('button', 'n-btn', c.claimed ? '受け取り済み' : '受け取る');
        b.disabled = !c.done || c.claimed;
        b.onclick = () => { if (!setSave(claimCommon(getSave(), ev, total, c.lv)).ok) return; audio?.playSe('se-buff'); draw(); };
        r.append(b);
        return r;
      }));
    }
    draw();
  }

  function rankingModal() {
    const body = el('div', 'ev-rankbox'), list = el('div', 'ev-rank'), mineLine = el('div', 'ev-rmine');
    const total = el('button', 'n-btn', '累計'), best = el('button', 'n-btn', '1回の最高');
    const tabs = el('div');
    const kills = el('button', 'n-btn', 'とどめを刺した人');
    const prizes = el('button', 'n-btn', '報酬');
    kills.onclick = () => show('kills');
    prizes.onclick = () => show('prizes');
    tabs.append(total, best, kills, prizes);
    body.append(tabs, list, mineLine);
    openModal({ title: 'ダメージランキング', body, actions: [{ label: '閉じる' }] });
    let request = 0;
    total.onclick = () => show('damage');
    best.onclick = () => show('best');
    show('damage');
    async function show(field) {
      const current = ++request;
      total.disabled = field === 'damage';
      best.disabled = field === 'best';
      list.textContent = '読み込み中…';
      mineLine.textContent = '';
      kills.disabled = field === 'kills';
      prizes.disabled = field === 'prizes';
      list.scrollTop = 0;
      if (prizes.disabled) { list.replaceChildren(...prizeRows()); return; }
      if (kills.disabled) {
        const rows = await fetchKills(ev);
        if (current !== request) return;
        if (!rows?.length) list.textContent = rows ? 'まだいません' : '読み込めませんでした';
        else list.replaceChildren(...rows.map(row => el('div', null, `Lv${row.lv}　${row.name}`)));
        return;
      }
      const r = await fetchRanking(ev, 10, field, getSave().profile?.name || 'ななし');
      if (current !== request) return;
      if (!r) { list.textContent = '読み込めませんでした'; return; }
      const rows = rankRows(r.top, r.uid, field);
      const rowEl = (x, p) => {
        const d = el('div', 'ev-rrow' + (x.me ? ' is-me' : '') + (x.rank <= 3 ? ` top${x.rank}` : ''));
        d.append(el('b', 'ev-rno', `${x.rank}位`), el('span', 'ev-rname', x.name || '名前なし'), el('span', 'ev-rdmg', x.damage.toLocaleString('ja-JP')));
        if (onHold && !x.me) onLongPress(d, () => onHold(p));
        return d;
      };
      list.replaceChildren(...rows.map(x => rowEl(x, r.top.find(p => p.uid === x.uid))));
      // 11位より下: 自分の前後(2026-12-30)
      if (r.near) {
        list.append(el('div', 'ev-rgap', '…'));
        list.append(...r.near.map(p => rowEl({ rank: p.rank, name: p.name, damage: p[field], me: p.uid === r.uid }, p)));
      }
      if (!rows.length) list.append(el('p', 'note', 'まだだれも挑戦していません'));
      const myRank = rankOf(r.mine, r.higher);
      mineLine.textContent = myRank ? `あなた ${myRank}位・${r.mine.toLocaleString('ja-JP')}` : 'あなたの記録はありません';
      if (myRank) mineLine.append(amountEl('div', 'ev-mr', `報酬 ${itemsText(rankReward(ev, myRank, field))}`));
    }
    // 順位の報酬の一覧(累計・1回の最高)。終わってから1日後にプレゼントBOXへ
    function prizeRows() {
      const out = [];
      for (const [field, name, table] of [['damage', '累計', ev.rankRewards], ['best', '1回の最高', ev.bestRewards]]) {
        out.push(el('div', 'ev-rhead', `${name}の順位`));
        table.forEach((x, i) => {
          const from = i ? table[i - 1].upTo + 1 : 1;
          const label = x.upTo === Infinity ? `${from}位〜` : from === x.upTo ? `${from}位` : `${from}〜${x.upTo}位`;
          const d = el('div', 'ev-rrow ev-prize');
          d.append(el('b', 'ev-rno', label), amountEl('span', 'ev-mr', itemsText(rankReward(ev, from, field))));
          out.push(d);
        });
      }
      out.push(el('p', 'note', '終わってから1日後にプレゼントBOXへ'));
      return out;
    }
  }
}

// ショップの「交換所」タブ(イベント開催中と、その後の延長期間だけ)
// 開催中のイベントと、前のイベントの交換所が重なったときは、イベントごとに分けて全部出す(2026-12-27)
export function exchangeTab({ deepReady = false, getSave, setSave, audio, now = () => Date.now() }) {
  const events = eventStates(now());
  if (!events.length) return null;
  const nameOf = x => {
    if (x.kind === 'char') return `${displayName(CHARACTERS[x.target])}(${CHARACTERS[x.target].rank})`;
    if (x.kind === 'stone') return `${displayName(CHARACTERS[x.target])}の覚醒石`;
    if (x.kind === 'cosmetic') return `${{ title: '称号', bg: '背景', mat: 'プレイマット', costume: 'コスチューム' }[COSMETICS[x.target].kind]}「${COSMETICS[x.target].name}」`;
    return { candy: `飴 ${x.amount}`, stones: `星片 ${x.amount}`, shards: `聖晶 ${x.amount}`, drops: `深層の雫 ${x.amount}` }[x.kind];
  };
  const section = ({ ev, phase }, rerender) => {
    const st = evSave(getSave(), ev);
    const head = el('div', 'sh-ex-head');
    head.append(amountEl('b', null, `${ev.medal.name} ${st.medals.toLocaleString('ja-JP')}`));
    if (phase === 'shop') head.append(el('small', null, events.length > 1 ? `${ev.name}は終了しました` : 'イベントは終了しました'));
    const list = el('div', 'sh-ex-list');
    for (const x of visibleExchange(getSave(), ev)) {
      if (!deepReady && x.kind === 'drops') continue;
      const r = el('div', 'sh-ex');
      // 見本: 押すと大きく見る(キャラ・覚醒石はキャラの詳細)。2026-12-31
      const thumb = lookThumb(x);
      const look = x.kind === 'char' || x.kind === 'stone' ? () => showCharDetail(x.target)
        : x.kind === 'cosmetic' ? () => openLook(COSMETICS[x.target], { name: getSave().profile?.name }) : null;
      if (look) { thumb.classList.add('tap'); thumb.onclick = () => { audio?.playSe('se-tap'); look(); }; }
      r.append(thumb, amountEl('span', 'sh-ex-nm', nameOf(x)), Number.isFinite(x.left) ? el('small', null, `残り ${x.left}/${x.limit}`) : '', amountEl('b', null, `メダル ${x.price}`));
      const b = el('button', 'n-btn', '交換');
      b.disabled = st.medals < x.price;
      b.onclick = () => {
        const max = exchangeMax(x, st.medals);
        const picker = exchangePicker(x, nameOf(x), getSave(), st.medals, max);
        openModal({ title: '交換所', body: picker.body, actions: [
          { label: '交換する', primary: true, onClick: () => {
            const next = exchange(getSave(), ev, x.id, now(), picker.count(), { deepReady });
            if (next !== getSave()) { if (!setSave(next).ok) return false; audio?.playSe('se-buff'); }
            rerender();
          } },
          { label: 'キャンセル' },
        ] });
      };
      r.append(b);
      list.append(r);
    }
    if (!list.childElementCount) list.append('交換できるアイテムはありません');
    return [head, list];
  };
  return {
    id: 'exchange', name: '交換所',
    render(box, rerender) {
      box.replaceChildren(...events.flatMap(e => section(e, rerender)));
    },
  };
}

function exchangePicker(x, name, save, medals, max) {
  const body = el('div', 'ex-picker');
  const item = el('div', 'ex-item');
  if (x.kind === 'char' || x.kind === 'stone') {
    item.append(portrait({ ...CHARACTERS[x.target], charId: x.target }, 'face'));
  }
  const look = x.kind === 'cosmetic' ? lookView(COSMETICS[x.target], { name: save.profile?.name }) : null;   // 交換したときの見た目(2026-12-31)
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
  body.append(...(look ? [look] : []), el('div', null, '以下のアイテムを交換しますか?'), item, controls);

  let count = 1;
  function balance(label, before, delta) {
    const row = el('div', 'ex-balance');
    const after = el('b');
    row.append(label, el('span', null, before.toLocaleString('ja-JP')), '▶', after);
    body.append(row);
    return () => { after.textContent = (before + (typeof delta === 'function' ? delta(count) : delta * count)).toLocaleString('ja-JP'); };
  }
  const owned = x.kind === 'stone' ? balance('所持数', stonesOf(save, x.target), 1)
    : x.amount ? balance('所持数', save[x.kind] || 0, x.amount) : null;
  const cost = balance('メダル', medals, n => -exchangeCost(x, n));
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
