import { CHARACTERS, displayName } from '../data/characters.js';
import { eventOf, countGachaPulls } from '../game/event.js';
import { MANAGERS, GACHA_TEACHERS } from '../data/managers.js';
import { pullTeacher, TEACHER_RATE, DUP_CANDY, pull, banners, rateTable, RATES, PICKUP_SHARE, PICKUP_DAYS, PACK_RATE } from '../game/gacha.js';
import { SHARD_PER_STONE } from '../game/awaken.js';
import { PULL_COST, ownedIds } from '../game/save.js';
import { traitInfo } from './describe.js';
import { portrait, unitOf } from './portrait.js';
import { revealPlan } from '../game/gacha-reveal.js';
import { startReveal } from './gacha-reveal.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { toast, openModal } from './modal.js';
import { icon } from './icons.js';
import { $, el, coin, rankTag } from './dom.js';
import { isDevSite } from '../net/firebase-config.js';


const teacherPortrait = id => portrait({ charId: 't-' + id, friend: id, name: MANAGERS[id].name, rank: '先生' });

export function card(r, i) {   // 結果の札(画面の確認用に export)
  if (r.kind === 'teacher') {
    const c = el('div', 'gacha-card sr new');
    const info = el('div', 'gc-info');
    info.append(el('div', 'rk', '先生'), el('div', 'nm', MANAGERS[r.id].name), el('div', 'tag', 'NEW'));
    c.append(teacherPortrait(r.id), info);
    c.style.animationDelay = `${i * 80}ms`;
    return c;
  }
  if (r.kind === 'candy') {
    const c = el('div', 'gacha-card candy');
    if (r.dup) c.append(el('div', 'nm', MANAGERS[r.dup].name));
    c.append(coin('飴', r.count, '×'));
    c.style.animationDelay = `${i * 80}ms`;
    return c;
  }
  const ch = CHARACTERS[r.charId];
  const c = el('div', `gacha-card ${ch.rank.toLowerCase()} ${r.kind}`);
  const tag = r.kind === 'new' ? 'NEW' : r.kind === 'stone' ? '覚醒石 +1' : r.kind === 'awaken' ? `覚醒 ${r.awaken}` : `経験値 +${r.exp}`;
  const info = el('div', 'gc-info');
  const nm = el('div', 'nm', displayName(ch));
  nm.style.setProperty('--len', [...displayName(ch)].length);   // 長い名前だけ札の幅に合わせて小さくする(css)
  info.append(el('div', 'rk', ch.rank), nm, el('div', 'tag', tag));
  c.append(portrait({ ...ch, charId: r.charId }, 'bust'), info);
  onLongPress(c, () => showCharDetail(r.charId, cardSave?.()?.roster[r.charId]));
  c.style.animationDelay = `${i * 80}ms`;
  return c;
}

// ガチャ画面。getSave / setSave でセーブを読み書きする
let cardSave = null;   // 札の長押しで、育成後のステータスを出すため
const pct = x => `${x >= 1 ? x.toFixed(2) : x.toFixed(3)}%`;
// 期限は日本時間で出す(ガチャの切り替わりは日本時間なので、どの国の端末でも同じ表示に。2026-12-27)
export const fmtUntil = d => {
  const j = new Date(d.getTime() + 9 * 3600000);
  return `${j.getUTCMonth() + 1}/${j.getUTCDate()} ${String(j.getUTCHours()).padStart(2, '0')}:${String(j.getUTCMinutes()).padStart(2, '0')} まで`;
};

// ガチャ詳細: 「ガチャ説明」と「提供割合」の2つのタブ
function showRates(b, details = false) {
  const teacher = b.id === 'teacher';
  const ov = el('div', 'cd-overlay');
  const box = el('div', 'cd-box gd-box');
  const tabs = el('div', 'gd-tabs'), body = el('div', 'gd-body');
  const pk = b.pickup ? CHARACTERS[b.pickup] : null;
  const explain = () => {
    if (teacher) {
      body.replaceChildren(el('div', 'gd-h', '教師ガチャ'),
        el('p', 'gd-p', `1回は星片 ${PULL_COST}、10回は星片 ${10 * PULL_COST}。毎回同じ確率で先生か飴1〜10個が出ます。`),
        el('p', 'gd-p', `持っている先生が出たら飴${DUP_CANDY}個になります。`),
        ...GACHA_TEACHERS.flatMap(id => {
          const m = MANAGERS[id];
          return [el('div', 'gd-h', m.name + ' ・ ' + m.subject), el('p', 'gd-p', '特性　' + m.trait.text),
            el('p', 'gd-p', m.skill.name + '　' + m.skill.text)];
        }));
      return;
    }
    const lines = [
      `「${b.name}」は、SSR・SR のキャラクターと飴が出るガチャです。`,
      ...(pk ? [`SSR が出たとき、${PICKUP_SHARE * 100}% の確率でピックアップの「${displayName(pk)}(SSR)」になります。`,
        ...(b.srPickup ? [`SR が出たとき、${Math.round(b.srShare * 100)}% の確率でピックアップの「${displayName(CHARACTERS[b.srPickup])}(SR)」になります。`,
          `限定キャラクターはこのガチャ(${fmtUntil(b.until)})とイベントの交換所でだけ手に入ります。`]
          : b.end ? [`開催期間は ${fmtUntil(b.until)}です。`]
          : [`ピックアップのキャラクターは ${PICKUP_DAYS} 日ごとに入れ替わります(${fmtUntil(b.until)})。`])] : ['すべてのキャラクターが同じ確率で出ます。']),
      '1回引くは星片 10、10回引くは星片 100 です。',
      '「10回引く」の10回目は、SR 以上のキャラクターが必ず出ます。',
      `「10回引く」は ${PACK_RATE * 100}% の確率で、10枚すべてが SSR の「ウルスラパック」になります。`,
      '持っていないキャラクターが出たら、手持ちに加わります。',
      'すでに持っているキャラクターが出たら、そのキャラクターの「覚醒石」が1個もらえます(自動では覚醒しません)。',
      '「キャラクター強化」で覚醒石を使って覚醒する(1段階ごとに全ステータスが上がる)か、「覚醒石変換」で砕いて「聖晶」にできます。',
      `聖晶は覚醒石1個で SR ${SHARD_PER_STONE.SR}・SSR ${SHARD_PER_STONE.SSR}。聖晶 50 で SR、200 で SSR の、持っているキャラクターの覚醒石と交換できます。`,
      '飴は1〜10個まとめて出ます。「キャラクター強化」の Lv強化で、1個で経験値 +100 になります。',
    ];
    body.replaceChildren(el('div', 'gd-h', 'ガチャ概要'), ...lines.map(t => el('p', 'gd-p', '・' + t)));
  };
  const rates = () => {
    if (teacher) {
      body.replaceChildren(el('div', 'gd-h', '1回・10回共通'),
        el('p', 'gd-p', `先生 ${TEACHER_RATE * 100}% ・ 飴 ${100 - TEACHER_RATE * 100}%`),
        ...GACHA_TEACHERS.map(id => {
          const row = el('div', 'gd-row');
          row.append(el('span', 'gd-nm', MANAGERS[id].name), el('span', 'gd-rate', pct(100 * TEACHER_RATE / GACHA_TEACHERS.length)));
          return row;
        }));
      return;
    }
    const t = rateTable(b.pickup, b.srPickup, b.srShare, b.ssrRate);
    const head = (title, x) => {
      const d = el('div', 'gd-sum');
      d.append(el('span', null, `SSR ${pct(x.SSR)}`), el('span', null, `SR ${pct(x.SR)}`), ...(x.candy ? [el('span', null, `飴 ${pct(x.candy)}`)] : []));
      return [el('div', 'gd-h', title), d];
    };
    const list = x => x.chars.map(c => {
      const ch = CHARACTERS[c.id], row = el('div', 'gd-row' + (c.id === b.pickup || c.id === b.srPickup ? ' pk' : ''));
      row.append(rankTag(ch.rank), el('span', 'gd-nm', displayName(ch) + (c.id === b.pickup || c.id === b.srPickup ? '(ピックアップ)' : '')), el('span', 'gd-rate', pct(c.rate)));
      return row;
    });
    // 10回引くはウルスラパックの分を含めた割合(2026-12-23 ユーザーの指示)
    body.replaceChildren(...head('「1回引く」', t.normal), ...head('「10回引く」の1〜9回目', t.ten), ...head('「10回引く」の10回目', t.tenth),
      el('div', 'gd-h', 'キャラクターごと(1回引く)'), ...list(t.normal),
      el('div', 'gd-h', 'キャラクターごと(10回引くの1〜9回目)'), ...list(t.ten),
      el('div', 'gd-h', 'キャラクターごと(10回引くの10回目)'), ...list(t.tenth));
  };
  const tab = (name, fn) => {
    const bt = el('button', 'gd-tab', name);
    bt.onclick = () => { for (const x of tabs.children) x.classList.toggle('on', x === bt); fn(); body.scrollTop = 0; };
    return bt;
  };
  const t1 = tab('ガチャ説明', explain), t2 = tab('提供割合', rates);
  tabs.append(el('div', 'gd-title', 'ガチャ詳細'), t1, t2);
  (teacher && !details ? t2 : t1).click();
  const close = el('button', 'n-iconbtn cd-x');
  close.setAttribute('aria-label', '閉じる');
  close.append(icon('close'));
  const done = () => ov.remove();
  close.onclick = done;
  ov.addEventListener('click', e => { if (e.target === ov) done(); });
  box.append(tabs, body, close);
  ov.append(box);
  document.getElementById('app').append(ov);
}

export function openGacha({ getSave, setSave, audio, canEdit = () => true, goTeams = null, needTeam = () => false }, bannerId) {
  cardSave = getSave;
  let list = banners(), cur = list.find(b => b.id === bannerId) || list[0];
  const drawBanner = () => {
    list = banners();
    cur = list.find(b => b.id === cur.id) || list[0];
    $('gacha-banners').replaceChildren(...list.map(b => {
      const bt = el('button', 'gb-item' + (b.id === cur.id ? ' on' : '') + ' ' + b.id);
      const pic = el('div', 'gb-pic');
      pic.append(b.id === 'teacher' ? teacherPortrait(GACHA_TEACHERS[0]) : portrait(unitOf(b.main), 'bust'));
      bt.append(pic, el('div', 'gb-name', b.name), el('div', 'gb-until', b.until ? fmtUntil(b.until) : 'いつでも'));
      bt.onclick = () => { cur = b; audio?.playSe('se-tap'); drawBanner(); };
      return bt;
    }));
    const c = CHARACTERS[cur.main];
    const teacher = cur.id === 'teacher';
    document.querySelector('#gacha .gs-sure').hidden = teacher;
    $('gs-pic').replaceChildren(teacher ? teacherPortrait(GACHA_TEACHERS[0]) : portrait({ ...c, charId: cur.main }, 'bust'));
    $('gs-banner').textContent = cur.name;
    $('gs-banner').className = 'gs-banner ' + cur.id;
    $('gs-until').textContent = cur.until ? fmtUntil(cur.until) : '';
    const ch = $('gs-char');
    if (teacher) {
      ch.replaceChildren(el('b', null, GACHA_TEACHERS.length + '人の先生'));
      $('gs-desc').textContent = `先生 ${TEACHER_RATE * 100}%・飴 ${100 - TEACHER_RATE * 100}%。持っている先生は飴${DUP_CANDY}個に変わります。`;
      fitPanel();
      return;
    }
    ch.replaceChildren(rankTag(c.rank), el('b', null, displayName(c)));
    const tr = traitInfo(c.trait);
    $('gs-desc').textContent = cur.srPickup
      ? `限定！ SSR「${displayName(c)}」と SR「${displayName(CHARACTERS[cur.srPickup])}」の出る確率アップ！`
      : cur.pickup
      ? `SSR「${c.name}」の出る確率アップ！ SSR が出たら ${PICKUP_SHARE * 100}% で${c.name}。${tr ? `特性「${tr.name}」。` : ''}`
      : `SSR ${RATES.SSR * 100}%・SR ${RATES.SR * 100}%。すべてのキャラクターが同じ確率で出ます。`;
    fitPanel();
  };
  const render = () => {
    const s = getSave();
    $('gacha-stones').textContent = s.stones.toLocaleString('ja-JP');
    $('gacha-owned').textContent = ownedIds(s).length;
    $('gacha-candy').textContent = s.candy.toLocaleString('ja-JP');
    $('gacha-1').disabled = s.stones < PULL_COST;
    $('gacha-10').disabled = s.stones < PULL_COST * 10;
    // 足りないときは、ボタンの小さい字で足りない数を知らせる(押せない理由が分かるように。2026-12-16 レビュー)
    const cost = (n, b) => {
      const price = PULL_COST * n;
      b.querySelector('small').replaceChildren(...(s.stones < price ? ['あと ', coin('星片', price - s.stones)] : [coin('星片', price)]));
    };
    cost(1, $('gacha-1')); cost(10, $('gacha-10'));
  };
  // 開発用サイトだけ: テスト用に星片を足すボタン(本番には出ない)
  if (isDevSite(location.hostname) && !$('gacha-dev-stones')) {
    const b = el('button', 'gs-dev', '＋星片(テスト)');
    b.id = 'gacha-dev-stones';
    b.onclick = () => { if (canEdit() && setSave({ ...getSave(), stones: getSave().stones + 3000 }).ok) render(); };
    document.querySelector('#gacha .gs-info').append(b);
  }
  const overlay = $('gacha-result-ov');
  let stopReveal;
  function closeResults() {
    stopReveal?.();
    stopReveal = null;
    overlay.hidden = true;
  }
  const go = times => {
    if (!canEdit()) return;
    // 画面を開いたまま期間が変わっていたら、今のピックアップで引く(期間が終わったものは引かない)
    const before = cur.pickup;
    drawBanner();
    if (cur.pickup !== before) { closeResults(); toast('ガチャが入れ替わりました。確かめてから、もう一度押してください'); return; }   // 切り替わった: 新しいガチャを見てから引き直してもらう
    const r = cur.id === 'teacher' ? pullTeacher(getSave(), times, Math.random)
      : pull(getSave(), times, Math.random, { pickup: cur.pickup, srPickup: cur.srPickup, srShare: cur.srShare, ssrRate: cur.ssrRate });
    if (!r.results) return;
    // 限定ガチャはイベントのミッション(限定ガチャを引く)に数える
    const ev = cur.ev ? eventOf(cur.ev) : null;
    if (!setSave(ev ? countGachaPulls(r.save, ev, times) : r.save).ok) return false;
    stopReveal?.();
    $('gacha-results').classList.toggle('one', times === 1);
    overlay.hidden = false;
    const foot = overlay.querySelector('.gr-foot');
    foot.classList.add("off");   // 場所は取ったまま見えなくする(札が縮まないように)
    $('gacha-result-close').hidden = true;
    stopReveal = startReveal({
      box: $('gacha-results'), results: r.results, plan: { ...revealPlan(r.results, Math.random), pack: !!r.pack },
      audio, makeCard: card,
      onAgain: () => go(times),
      onDone() {
        const again = $('gacha-again');
        const missing = times * PULL_COST - getSave().stones;
        again.disabled = missing > 0;
        const note = again.querySelector('small');
        note.textContent = missing > 0 ? 'あと 星片 ' + missing : '';
        note.hidden = missing <= 0;   // 足りているときは行ごと消す(Safari で空の行が場所を取って文字が上に寄った)
        $('gacha-result-close').hidden = false;
        $('gacha-result-teams').hidden = !(goTeams && needTeam() && ownedIds(getSave()).length >= 3);
        foot.classList.remove("off");
      },
    });
    render();
  };
  function ask(times) {
    audio?.playSe('se-tap');
    const stones = getSave().stones;
    const cost = times * PULL_COST;
    openModal({
      ...pullConfirmation(times, stones, go),
      body: ['消費 ', coin('星片', cost), '\n今 ', coin('星片', stones), ' → 後 ', coin('星片', stones - cost)],
    });
  }
  $('gacha-1').onclick = () => ask(1);
  $('gacha-10').onclick = () => ask(10);
  $('gacha-result-close').onclick = closeResults;
  $('gacha-result-teams').onclick = () => { closeResults(); audio?.playSe('se-tap'); goTeams?.(); };
  $('gs-get').onclick = () => cur.id === 'teacher' ? showRates(cur, true) : showCharDetail(cur.main, null, { max: true, title: '獲得詳細', choices: [cur.main, cur.pickup, cur.srPickup].filter((id, i, a) => id && a.indexOf(id) === i) });
  $('gs-rates').onclick = () => showRates(cur);
  $('gacha-result-ov').hidden = true;
  $('gacha-results').replaceChildren();
  drawBanner();
  render();
  fitPanel();
  return { refresh: render };   // 外でセーブが変わったら数だけ描き直す(引いている途中の演出・開いている確認はそのまま)
}

// 文字が大きめの端末で中身が入りきらないときは、説明を隠して引くボタンを見せる(説明は「ガチャ詳細」にもある)
// 途中で切れた文を見せないよう、行の途中で切らずに丸ごと隠す
function fitPanel() {
  const panel = document.querySelector('#gacha .gs-panel'), desc = document.getElementById('gs-desc');
  if (!panel || !desc) return;
  desc.hidden = false;
  if (panel.scrollHeight > panel.clientHeight + 1) desc.hidden = true;
}
let fitWatch = null;
if (typeof ResizeObserver === 'function' && typeof document !== 'undefined') {
  fitWatch = new ResizeObserver(() => { if (!document.getElementById('gacha')?.hidden) fitPanel(); });
  const p = document.querySelector('#gacha .gs-panel');
  if (p) fitWatch.observe(p);
}

export function pullConfirmation(times, stones, execute) {
  const title = times + '回引く';
  const cost = times * PULL_COST;
  const fmt = n => n.toLocaleString('ja-JP');
  return {
    title, hideTitle: true, confirmation: true,   // 見出しはボタンと同じ文言なので見せない(ユーザーの指示)
    body: `消費 星片 ${fmt(cost)}\n今 ${fmt(stones)} → 後 ${fmt(stones - cost)}`,
    actions: [{ label: 'キャンセル' }, { label: title, primary: true, onClick: () => execute(times) }],
  };
}
