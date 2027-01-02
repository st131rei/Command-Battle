import { MANAGER_IDS } from '../data/managers.js';
import { managerSlot } from './char-detail.js';
import { DEFAULT_MANAGER } from '../game/managers.js';
// 大会モードの画面(2027-01-02)。最初 → 待合 → 対戦表 → チーム選び → 対戦 → 最終順位と報酬
// 対戦表は大会の組(groups)と試合の結果から、全員の端末で同じように計算する(進行役の端末はいらない)
// 画面を閉じても(対戦に行っても)大会の状態はこのファイルの中に残し、戻ってきたら続きから出す
import * as fb from '../net/firebase.js';
import { TOUR } from '../data/tournament.js';
import { tourChars, teamProblem, tourFighter, makeGroups, tourPlan, standings, myNext, readyMatches, inGroups, usedChars, tourDone, finalRanks, rewardFor, claimReward, matchResult, guestResult, resultsOf, stageName, stagesOf } from '../game/tournament.js';
import { CHARACTERS, displayName } from '../data/characters.js';
import { autoOwn } from '../game/cpu.js';
import { cleanName } from '../game/friends.js';
import { readText, writeText, readJson, writeJson } from '../game/prefs.js';
import { portrait, unitOf } from './portrait.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { openModal, toast } from './modal.js';
import { $, el, rankTag } from './dom.js';
import { lobbyOptions, PVP_SPEED } from './lobby.js';

export const TOUR_CODE_KEY = 'cb-tour';  // 今入っている大会のコード(開き直しても戻れるように)
const PENDING_KEY = 'cb-tour-pending'; // 書けなかった試合の結果(次に開いたときに書き直す)
const NET_MS = 12000;
const ROOM_FRESH_MS = 20 * 60 * 1000;  // この時間より古い部屋は「対戦中」、古い待ちは「相手が待っています」と出さない
const REWATCH_MS = 5000;               // 見張りが切れたら、この後に見張り直す
const RESEND_MS = 5000;                // 結果を送れなかったら、この後に送り直す
const T = p => fb.withTimeout(p, NET_MS);

const errText = e => {
  const c = e?.code || '';
  if (c === 'not-found') return '大会が見つかりません。コードを確かめてください';
  if (c === 'tour-closed') return 'この大会はもう始まっています';
  if (c === 'tour-size') return `${TOUR.min}〜${TOUR.max}人で始められます`;
  if (c.includes('permission')) return 'サーバーに断られました';
  if (c.includes('unavailable') || c.includes('network') || c === 'network-timeout') return '通信できません。電波を確かめてください';
  return '通信できませんでした' + (c ? `(${c})` : '');
};

// ---- 計算(画面から切り離してテストできるもの。大会の結果と段の計算は game/tournament.js) ----
const fresh = (t, now = Date.now()) => Number.isFinite(t) && now - t < ROOM_FRESH_MS;
// 試合の今の様子(結果が無いとき): 'playing' = 部屋がある(対戦中)、'waiting' = b が待っている、'' = どちらでもない
export function liveState(live, now = Date.now()) {
  if (!live || live.result) return '';
  if (live.room && fresh(live.at, now)) return 'playing';
  if (live.waiting && fresh(live.waiting, now)) return 'waiting';
  return '';
}
// 不戦勝にできる試合: 始められる試合のうち、自分が出ない試合(作った人か参加者だけ)
export function forfeitable(plan, tour, uid) {
  if (!tour?.players?.[uid] && tour?.owner !== uid) return [];
  return readyMatches(plan).filter(m => m.a !== uid && m.b !== uid).map(m => m.mid);
}
const rewardText = r => [r.stones ? `星片 ${r.stones}` : '', r.drops ? `深層の雫 ${r.drops}` : ''].filter(Boolean).join('・');
const planOf = (t, matches) => tourPlan(t, resultsOf(matches));

// 試合の結果を送る係。送れなかったら delay 後にまとめて送り直す(待ちは1つだけで、重ねない)
// entries() = 今送るもの [[mid, entry]]、send(entry, mid) = 書く(Promise<boolean>)、drop(mid) = 送れたので端末から消す
// onDone(mid, entry, written) = 書き終わった、onChange() = 送っている・待っている様子が変わった
// 断られた(permission)ものは時間では送り直さない(開き直す・電波が戻る・ボタンで送る)
export function makeSender({ entries, send, drop, onDone = () => {}, onChange = () => {}, delay = RESEND_MS, later = setTimeout, cancel = clearTimeout }) {
  const sending = new Set();
  let timer = null;
  const quiet = f => { try { f(); } catch { /* 画面の都合で落ちても、送る係は止めない */ } };
  const retry = () => { if (timer === null) timer = later(() => { timer = null; flush(); }, delay); };
  function flush() {
    let changed = timer !== null;
    if (timer !== null) { cancel(timer); timer = null; }
    for (const [mid, entry] of entries()) {
      if (sending.has(mid)) continue;
      sending.add(mid); changed = true;
      Promise.resolve().then(() => send(entry, mid)).then(
        written => { sending.delete(mid); quiet(() => drop(mid)); quiet(() => onDone(mid, entry, written)); },
        e => { sending.delete(mid); if (!String(e?.code || '').includes('permission')) retry(); },
      ).then(() => quiet(onChange));
    }
    if (changed) quiet(onChange);
  }
  return { flush, active: () => sending.size > 0 || timer !== null };
}

// ---- 描画(データだけを受け取る。撮影ではダミーのデータを渡す) ----
// v = { view, code, uid, tour, matches, msg, pick, busy, claimed, retry }、h = 押したときの処理
export function drawTour(root, v, h) {
  root.replaceChildren();
  for (const c of [...root.classList]) if (c.startsWith('tr-')) root.classList.remove(c);
  root.classList.add('tr-' + (v.view || 'start'));
  const back = el('button', 'n-btn back-like tr-back', 'もどる');
  back.onclick = h.back;
  const d = { v, h, t: v.tour, back, msg: el('p', 'note tr-msg', v.msg || ''), name: uid => v.tour?.players?.[uid] || '？' };
  if (v.view === 'start' || v.view === 'loading') { drawStart(root, d); return; }
  if (v.view === 'lobby') { drawLobby(root, d); return; }
  d.results = resultsOf(v.matches);
  d.plan = tourPlan(d.t, d.results);
  d.used = usedChars(d.plan, v.uid);
  if (v.view === 'pick') drawPick(root, d);
  else if (v.view === 'wait') drawWait(root, d);
  else drawBoard(root, d);
}

// 「もどる」と、もう1つのボタンを並べた下の段
const footOf = (back, other) => { const foot = el('div', 'tr-foot'); foot.append(back, other); return foot; };

function drawStart(root, { v, h, back, msg }) {
  const box = el('div', 'tr-card n-frame');
  box.append(el('h2', null, '大会'));
  if (v.view === 'loading') box.append(el('p', 'note', v.msg || '読み込んでいます…'));
  else {
    const make = el('button', 'n-btn primary', '大会を作る');
    make.onclick = h.create; make.disabled = !!v.busy;
    const row = el('div', 'tr-join');
    const input = el('input');
    Object.assign(input, { type: 'text', maxLength: 8, autocomplete: 'off', spellcheck: false, placeholder: '大会コード', id: 'tr-code-in' });
    input.setAttribute('autocapitalize', 'characters');
    input.value = v.input || '';
    const join = el('button', 'n-btn', '入る');
    join.onclick = () => h.join(input.value); join.disabled = !!v.busy;
    row.append(input, join);
    box.append(make, el('div', 'tr-or', 'または'), row, msg);
  }
  box.append(back);
  root.append(box);
}

function drawLobby(root, { v, h, t, back, msg, name }) {
  const ids = Object.keys(t.players);
  const owner = t.owner === v.uid;
  const side = el('div', 'tr-side n-frame');
  side.append(el('span', 'n-tag cyan', '大会コード'), el('div', 'room-code tr-code', v.code),
    el('p', 'note', owner ? 'このコードを参加する人に伝えてください' : '作った人が始めるのを待っています'));
  if (owner) {
    const start = el('button', 'n-btn primary', '締め切って始める');
    start.disabled = ids.length < TOUR.min || !!v.busy;
    start.onclick = h.start;
    side.append(start);
  }
  const joined = !!t.players[v.uid];
  if (!joined) {
    side.append(el('p', 'note', 'この大会に参加していません'));
    const again = el('button', 'n-btn primary', '参加する');
    again.onclick = () => h.join(v.code); again.disabled = !!v.busy;
    side.append(again);
  }
  const leave = el('button', 'n-btn', joined && !owner ? '大会から抜ける' : 'この大会を閉じる');
  leave.onclick = joined && !owner ? h.quit : h.leave;
  leave.disabled = !!v.busy;
  side.append(msg, footOf(back, leave));
  const list = el('div', 'tr-main n-frame');
  list.append(el('div', 'tr-h', `参加者 ${ids.length}人`));
  const ul = el('div', 'tr-players');
  for (const uid of ids) {
    const p = el('div', 'tr-player' + (uid === v.uid ? ' me' : ''), name(uid));
    if (uid === t.owner) p.append(el('small', 'n-tag', '主催'));
    else if (owner) {
      const kick = el('button', 'n-btn tr-kick', '外す');
      kick.onclick = () => h.kick(uid); kick.disabled = !!v.busy;
      p.append(kick);
    }
    ul.append(p);
  }
  list.append(ul);
  const rules = el('div', 'tr-rules');
  rules.append(el('div', 'tr-h', 'ルール'), ...[
    '全員 Lv50 で戦います',
    'SSR・SR から好きな3体を選んで戦います',
    '一度使ったキャラは、この大会ではもう使えません',
  ].map(t => el('p', 'note', t)));
  if (owner && v.noTurn) rules.append(el('p', 'note warn', '設定の「通信」が空です。つながらない組が出ることがあります'));
  list.append(rules);
  root.append(side, list);
}

function drawPick(root, { v, h, back, name, used }) {
  const m = v.pick.match;
  const chosen = v.pick.ids;
  const head = el('div', 'tr-pick-head');
  const slots = el('div', 'tr-slots');
  for (let i = 0; i < 3; i++) {
    const id = chosen[i];
    const s = el('button', 'tr-slot' + (id ? ' filled' : ''));
    if (id) {
      const nm = el('span', 'pi-name');
      nm.append(rankTag(CHARACTERS[id].rank), el('b', null, displayName(CHARACTERS[id])));
      s.append(portrait(unitOf(id), 'face'), nm);
      s.onclick = () => h.toggle(id);
      onLongPress(s, () => showCharDetail(id, autoOwn(id, TOUR.level, 0), { max: true }));
    } else s.textContent = '空き';
    slots.append(s);
  }
  const problem = chosen.length === 3 ? teamProblem(chosen, used) : '';
  const ok = el('button', 'n-btn primary tr-ok', '決定');
  ok.disabled = chosen.length !== 3 || !!problem || !!v.busy;
  ok.onclick = h.decide;
  const info = el('div', 'tr-pick-info');
  info.append(el('b', null, `${name(m.a === v.uid ? m.b : m.a)}さんと対戦`), el('span', 'note', problem || v.msg || 'SSR・SR から3体選んでください。使ったキャラは、この大会ではもう使えません'));
  const manager = managerSlot(MANAGER_IDS, v.pick.manager, h.selectManager);
  manager.disabled = !!v.busy;
  info.append(manager);
  head.append(back, info, slots, ok);
  const pool = el('div', 'tr-pool');
  // SSR → SR、同じ名前どうしを並べる
  const order = tourChars().sort((x, y) => (x.rank === y.rank ? 0 : x.rank === 'SSR' ? -1 : 1) || CHARACTERS[x.id].name.localeCompare(CHARACTERS[y.id].name, 'ja') || x.id.localeCompare(y.id));
  for (const { id, rank } of order) {
    const c = CHARACTERS[id];
    const isUsed = used.includes(id);
    const b = el('button', 'pool-item tr-char' + (chosen.includes(id) ? ' in' : '') + (isUsed ? ' used' : ''));
    const nm = el('span', 'pi-name');
    const top = el('span', 'pi-top');
    top.append(rankTag(rank), el('b', null, c.name), ...(c.variant ? [el('small', 'tr-var', c.variant)] : []));
    nm.append(top, ...(isUsed ? [el('span', 'pw', '使用済み')] : []));
    b.append(portrait(unitOf(id), 'face'), nm);
    b.disabled = isUsed;
    b.onclick = () => h.toggle(id);
    onLongPress(b, () => showCharDetail(id, autoOwn(id, TOUR.level, 0), { max: true }));
    pool.append(b);
  }
  root.append(head, pool);
}

function drawWait(root, { v, h, back, name }) {
  const m = v.pick.match;
  const box = el('div', 'tr-card n-frame');
  box.append(el('h2', null, `${name(m.a)}さんとの試合`), el('p', 'note', v.msg || `${name(m.a)}さんが部屋を作るのを待っています…`));
  if (v.retry) {
    const again = el('button', 'n-btn primary', 'もう一度入る');
    again.onclick = h.retry;
    box.append(again);
  }
  back.textContent = 'やめる';
  box.append(back);
  root.append(box);
}

// 対戦表
function drawBoard(root, { v, h, t, back, msg, name, results, plan, used }) {
  const done = tourDone(t, results);
  const ranks = done ? finalRanks(t, results) : [];
  const side = el('div', 'tr-side n-frame');
  const title = el('div', 'tr-title');
  title.append(el('span', 'n-tag cyan', done ? '大会 終了' : '大会'), el('b', 'tr-code-sm', v.code));
  side.append(title);
  if (!inGroups(t, v.uid)) side.append(el('p', 'note', t.players[v.uid] ? '締め切りに間に合いませんでした' : 'この大会には参加していません'));
  else if (done) {
    const rank = ranks.indexOf(v.uid) + 1;
    side.append(el('div', 'tr-rank', `${rank}位`));
    const r = rewardFor(rank, ranks.length);
    if (r) side.append(el('p', 'note', v.claimed ? `報酬 ${rewardText(r)} を受け取りました` : `報酬 ${rewardText(r)}`));
    if (r && !v.claimed) {
      const get = el('button', 'n-btn primary', '報酬を受け取る');
      get.onclick = h.claim;
      side.append(get);
    }
  } else {
    const next = myNext(plan, v.uid);
    const mine = plan.filter(m => m.a === v.uid || m.b === v.uid);
    side.append(el('div', 'tr-h', 'あなたの次の試合'));
    if (next.length) {
      for (const m of next) {
        const row = el('div', 'tr-next');
        row.append(el('b', null, `${name(m.a === v.uid ? m.b : m.a)}さん`));
        const ls = liveState(v.matches?.[m.mid]);
        if (m.a === v.uid && ls === 'waiting') row.append(el('small', 'n-tag cyan', '相手が待っています'));
        else if (m.b === v.uid && ls === 'playing') row.append(el('small', 'n-tag cyan', '部屋があります'));
        const go = el('button', 'n-btn primary', '対戦する');
        go.onclick = () => h.play(m);
        row.append(go);
        side.append(row);
      }
    } else side.append(el('p', 'note', mine.length && mine.every(m => m.result) ? 'あなたの試合はすべて終わりました' : 'ほかの試合が終わるのを待っています'));
  }
  if (used.length) {
    const faces = el('div', 'tr-used');
    for (const id of used) faces.append(portrait(unitOf(id), 'face'));
    side.append(el('div', 'tr-h', '使用済み'), faces);
  }
  const leave = el('button', 'n-btn', 'この大会を閉じる');
  leave.onclick = h.leave;
  if (v.pending) {
    side.append(el('p', 'note tr-pending', v.resending ? 'まだ送れていない結果があります。送り直しています' : 'まだ送れていない結果があります'));
    if (!v.resending) {
      const again = el('button', 'n-btn tr-resend', '送り直す');
      again.onclick = h.resend;
      side.append(again);
    }
  }
  side.append(msg, footOf(back, leave));

  const main = el('div', 'tr-main n-frame');
  if (done) {
    const box = el('div', 'tr-stage tr-final');
    box.append(el('div', 'tr-h', '最終順位'));
    ranks.forEach((uid, i) => {
      const row = el('div', 'tr-fin' + (uid === v.uid ? ' me' : '') + (i < 3 ? ` top${i + 1}` : ''));
      row.append(el('b', null, `${i + 1}位`), el('span', null, name(uid)));
      box.append(row);
    });
    main.append(box);
  }
  const canFf = new Set(done ? [] : forfeitable(plan, t, v.uid));
  const stages = stagesOf(plan);
  const groupCount = stages.filter(s => s.stage[0] === 'g').length;
  for (const s of stages) {
    const box = el('div', 'tr-stage');
    box.append(el('div', 'tr-h', stageName(s.stage, groupCount, s.members.length)));
    const table = el('table', 'tr-table');
    const head = el('tr');
    for (const x of ['', '名前', '勝ち', '差', 'HP']) head.append(el('th', null, x));
    table.append(head);
    standings(s.members, s.matches, t.seed).forEach((r, i) => {
      const tr = el('tr', r.uid === v.uid ? 'me' : '');
      tr.append(el('td', 'tr-no', String(i + 1)), el('td', 'tr-nm', name(r.uid)), el('td', null, String(r.wins)),
        el('td', null, (r.diff > 0 ? '+' : '') + r.diff), el('td', null, String(r.hp)));
      table.append(tr);
    });
    box.append(table);
    for (const m of s.matches) {
      const row = el('div', 'tr-match' + (m.a === v.uid || m.b === v.uid ? ' mine' : '') + (m.result ? ' over' : ''));
      row.append(el('span', 'tr-vs', `${name(m.a)} vs ${name(m.b)}`));
      const ls = liveState(v.matches?.[m.mid]);
      const state = m.result
        ? (m.result.forfeit ? `${name(m.result.winner)} 不戦勝` : m.result.winner ? `${name(m.result.winner)} の勝ち` : '引き分け')
        : ls === 'playing' ? '対戦中' : ls === 'waiting' ? '待っています' : '';
      row.append(el('span', 'tr-st', state));
      if (canFf.has(m.mid)) {
        const f = el('button', 'n-btn tr-ff', '不戦勝にする');
        f.onclick = () => h.forfeit(m);
        row.append(f);
      }
      box.append(row);
    }
    main.append(box);
  }
  root.append(side, main);
}

// ---- 画面の動き ----
const S = { code: '', uid: '', tour: null, tourTurn: null, matches: {}, view: 'start', msg: '', input: '', pick: null, busy: false, failedRooms: new Set(), retry: false };

// 書けなかった試合の結果(端末に残す)と、それを送る係。画面を閉じても(対戦の画面にいても)送り直す
let store = null, sender = null, redraw = null;
const loadPending = () => readJson(store, PENDING_KEY, {}) || {};
const savePending = p => writeJson(store, PENDING_KEY, p);
const dropPending = mid => { const q = loadPending(); delete q[mid]; savePending(q); };
// 今の大会の、まだ結果が届いていないもの(結果が届いたものは消す)
function duePending() {
  const out = [];
  for (const [mid, x] of Object.entries(loadPending())) {
    if (x?.code !== S.code) continue;
    if (S.matches[mid]?.result) dropPending(mid);
    else out.push([mid, x]);
  }
  return out;
}
function senderOf(storage) {
  store = storage;
  if (sender) return sender;
  sender = makeSender({
    entries: duePending,
    send: (x, mid) => fb.withTimeout(fb.setMatchResult(x.code, mid, x), NET_MS),
    drop: dropPending,
    onDone: (mid, x, written) => { if (!written) toast('この試合は、先に別の結果が記録されていました'); },
    onChange: () => redraw?.(),
  });
  globalThis.addEventListener?.('online', () => sender.flush());   // 電波が戻ったらすぐ送る
  return sender;
}

export function openTournament(ctx) {
  const { getSave, setSave, storage, nav, audio, canEdit } = ctx;
  const root = $('tournament');
  let turnFor = '';   // 作った人の通信の設定を読みに行った大会
  let closed = false, stopTour = null, stopMatches = null, watching = '', matchesOn = '', rewatch = null, rematch = null, matchToken = 0, watchErr = '';
  if (!S.code) S.code = readText(storage, TOUR_CODE_KEY) || '';
  const send = senderOf(storage);

  const myName = () => cleanName(getSave().profile?.name) || 'プレイヤー';
  const pendingCount = () => Object.entries(loadPending()).filter(([mid, x]) => x?.code === S.code && !S.matches[mid]?.result).length;
  const claimedNow = () => (getSave().tourClaimed || []).includes(S.code);

  function render() {
    if (closed) return;
    let view = S.view;
    if (!S.code) view = 'start';
    else if (!S.tour || !S.uid) view = 'loading';
    else if (S.tour.state === 'open') view = 'lobby';
    else if (!['pick', 'wait'].includes(view) || !S.pick) view = 'board';
    S.view = view;
    try {
      drawTour(root, { ...S, view, noTurn: !ctx.loadTurn().key, claimed: claimedNow(), pending: view === 'board' ? pendingCount() : 0, resending: send.active() }, handlers);
    } catch (e) {
      // 計算の途中で落ちても、戻れるようにだけはしておく
      root.replaceChildren(el('p', 'note', '表示できませんでした: ' + (e?.message || e)));
      const b = el('button', 'n-btn', 'もどる'); b.onclick = nav.back; root.append(b);
    }
    if (view === 'board') afterBoard();
  }
  const say = t => { S.msg = t; render(); };

  // 見張り: 大会は誰でも読める。試合は参加者しか読めないので、自分が参加者(players)のときだけ見張る
  // matchesOn = 試合を見張っている(始めている・見張り直しを待っている)大会のコード
  function stopMatchWatch() { matchToken++; stopMatches?.(); stopMatches = null; matchesOn = ''; clearTimeout(rematch); }
  function stopWatch() { stopTour?.(); stopTour = null; watching = ''; clearTimeout(rewatch); stopMatchWatch(); }
  const showLost = e => { watchErr = errText(e); say(watchErr); };
  // 大会の見張りが切れたら知らせて、少し後に見張り直す
  const lostWatch = code => e => {
    if (closed || S.code !== code || watching !== code) return;
    stopWatch();
    showLost(e);
    rewatch = setTimeout(() => { if (!closed && S.code === code) watch(); }, REWATCH_MS);
  };
  const member = () => !!S.uid && !!S.tour?.players?.[S.uid];
  // 試合の見張りを、参加者かどうかに合わせて始める・止める
  function syncMatchWatch() {
    if (closed) return;
    const code = watching && watching === S.code && member() ? watching : '';
    if (code === matchesOn) return;
    stopMatchWatch();
    if (code) watchMatchesOf(code);
  }
  async function watchMatchesOf(code) {
    const token = matchToken;
    matchesOn = code;
    // 試合の見張りが切れても、大会の見張りは止めない。少し後に見張り直す
    const lost = e => {
      if (closed || token !== matchToken) return;
      stopMatches?.(); stopMatches = null;
      if (!String(e?.code || '').includes('permission')) showLost(e);   // 外された直後の断りは知らせない
      rematch = setTimeout(() => { if (token === matchToken) { matchesOn = ''; syncMatchWatch(); } }, REWATCH_MS);
    };
    try {
      const stop = await fb.watchMatches(code, m => {
        if (S.code !== code || token !== matchToken) return;
        S.matches = m; onMatches(); render();
      }, lost);
      if (closed || token !== matchToken) { stop(); return; }
      stopMatches = stop;
    } catch (e) { lost(e); }
  }
  async function watch() {
    if (!S.code || watching === S.code) return;
    stopWatch();
    const code = S.code;
    watching = code;
    try {
      const a = await fb.watchTour(code, t => {
        if (S.code !== code) return;
        if (!t) { forget(); say('大会が見つかりません'); return; }
        if (watchErr && S.msg === watchErr) S.msg = '';   // 見張り直せたら、切れた知らせを消す
        watchErr = '';
        S.tour = t; loadTourTurn(code); syncMatchWatch(); render();
      }, lostWatch(code));
      if (closed || watching !== code) { a(); return; }
      stopTour = a;
    } catch (e) { if (watching === code) lostWatch(code)(e); }
  }
  // 作った人の通信の設定を読む(始まった大会の参加者だけ。端末には残さない)
  function loadTourTurn(code) {
    if (turnFor === code || S.tour?.state !== 'running' || !member()) return;
    turnFor = code;
    // 空(まだ書かれていない)・読めなかったときは、次の知らせでまた読む
    fb.getTourTurn(code).then(t => { if (S.code !== code) return; S.tourTurn = t; if (!t.key && turnFor === code) turnFor = ''; })
      .catch(() => { if (turnFor === code) turnFor = ''; });
  }
  // 部屋を作る前に、作った人の設定が手元に無ければ読み直す(始まった直後は、まだ届いていないことがある)
  async function freshTurn() {
    if (ctx.loadTurn().key || S.tourTurn?.key) return;
    const code = S.code;
    try { const t = await fb.withTimeout(fb.getTourTurn(code), 4000); if (S.code === code) S.tourTurn = t; } catch { /* 無くてもつなぐ */ }
  }
  // 使う通信の設定: 先に挙げたものから、入っているものを使う
  const turnFrom = (...list) => list.find(x => x?.app && x?.key) || { app: '', key: '' };
  function forget() {
    stopWatch();
    S.code = ''; S.tour = null; S.tourTurn = null; turnFor = ''; S.matches = {}; S.pick = null; S.view = 'start';
    writeText(storage, TOUR_CODE_KEY, '');
    render();
  }
  function enter(code) {
    S.code = code; S.tour = null; S.tourTurn = null; turnFor = ''; S.matches = {}; S.view = 'board'; S.msg = ''; S.pick = null;
    writeText(storage, TOUR_CODE_KEY, code);
    watch(); render();
  }

  // 試合の結果を書く。書けるまで端末に残して送り直す(送る係は画面の外。結果は最初の1回だけ残る)
  function record(mid, entry) {
    const p = loadPending(); p[mid] = entry; savePending(p);
    send.flush();
  }
  function onMatches() {
    send.flush();
    // b: a が部屋を作ったら入る
    if (S.view === 'wait' && S.pick) {
      const live = S.matches[S.pick.match.mid];
      if (live?.result) { S.view = 'board'; S.pick = null; return; }
      if (live?.room && !S.failedRooms.has(live.room)) joinRoom(live);
      else S.retry = !!live?.room;
    }
  }
  let finishing = false;
  function afterBoard() {
    const t = S.tour;
    if (!t || t.state !== 'running' || t.owner !== S.uid || finishing) return;
    if (!tourDone(t, resultsOf(S.matches))) return;
    finishing = true;
    fb.finishTour(S.code).catch(() => { finishing = false; });
  }
  const setWaiting = (m, on) => { fb.setMatchWaiting(S.code, m.mid, m, on).catch(() => {}); };

  // ---- 対戦(石・ランク・戦績・対戦中の印は使わない) ----
  // 切断の勝ち負けはふだんの対戦と同じ(lobby.js)。決着すれば a が、b が勝てば b も書く(最初の1回だけ残る)
  // 切断で決まったときは勝った側だけが書く
  const baseOptions = (ids, extra) => lobbyOptions(ctx, ids.map(tourFighter), { deep: false, fixedSpeed: PVP_SPEED, onMatchVoid: () => {}, ...extra });
  function hostRoom(m, ids) {
    const code = S.code, other = m.b, manager = S.pick.manager;
    const plan = planOf(S.tour, S.matches);
    const turn = turnFrom(ctx.loadTurn(), S.tourTurn);
    let room = '';
    S.view = 'board'; S.pick = null;
    const params = { mode: 'host', options: baseOptions(ids, {
      title: `${S.tour.players[other] || ''}さんとの試合`,
      turn: () => turn,
      manager, tour: { used: usedChars(plan, other), mid: m.mid },
      onMatchStart: () => {},
      onCode: r => { room = r; fb.setMatchRoom(code, m.mid, { a: m.a, b: m.b, room: r, turn }).catch(() => params.session?.status('部屋を知らせられませんでした。電波を確かめてください')); },
      onMatchEnd: (state, side, { hello, dropped } = {}) => {
        if (hello?.uid !== other || hello?.tour?.mid !== m.mid || !Array.isArray(hello?.tour?.ids)) return '対戦相手が違うので、記録しませんでした';
        if (dropped && state.winner !== 'A') return '';
        record(m.mid, { code, a: m.a, b: m.b, result: matchResult(state, m, ids, hello.tour.ids) });
        return '結果を送っています';
      },
      // 部屋を閉じたら(始まらなかった・終わった)、b が古い部屋に入りに行かないように消す
      onCleanup: () => { if (room) fb.clearMatchRoom(code, m.mid, room).catch(() => {}); },
    }) };
    nav.go('lobby', params);
  }
  function joinRoom(live) {
    const pick = S.pick, m = pick.match, ids = pick.ids, code = S.code, room = live.room;
    const sent = fb.turnOf(live);
    const turn = turnFrom(sent, ctx.loadTurn(), S.tourTurn);
    let started = false, teamRefused = false;
    S.view = 'board'; S.retry = false;
    nav.go('lobby', { mode: 'join', options: baseOptions(ids, {
      initialCode: room,
      title: `${S.tour.players[m.a] || ''}さんとの試合`,
      turn: () => turn,
      manager: pick.manager, tour: { code, mid: m.mid, ids },
      helloExtra: { uid: S.uid },
      onMatchStart: () => { started = true; },
      onMatchEnd: state => {
        if (state.winner !== 'B') return '';
        record(m.mid, { code, a: m.a, b: m.b, result: guestResult(state, m, ids) });
        return '結果を送っています';
      },
      onRefused: reason => { teamRefused = reason === 'tour-team'; },
      onCleanup: () => {
        if (teamRefused) { S.pick = { ...pick, ids: [] }; S.view = 'pick'; S.msg = 'チームを受け付けられませんでした。選び直してください'; return; }
        // 入った部屋・つながらなかった部屋には、もう入りに行かない(a が作り直すのを待つ)
        S.failedRooms.add(room);
        if (!started) { S.pick = pick; S.view = 'wait'; S.retry = true; setWaiting(m, true); } else S.pick = null;
      },
    }) });
  }

  const busy = async (text, job) => {
    S.busy = true; say(text);
    try { await job(); S.busy = false; }
    catch (e) { S.busy = false; say(errText(e)); }
  };
  const handlers = {
    back: () => { audio?.playSe('se-tap'); if (!handleBack()) nav.back(); },
    resend: () => { audio?.playSe('se-tap'); send.flush(); },
    create() {
      if (!canEdit()) return;
      busy('大会を作っています…', async () => { const code = await T(fb.createTour(myName())); S.busy = false; fb.setTourTurn(code, ctx.loadTurn()).catch(() => {}); enter(code); });
    },
    join(text) {
      if (!canEdit()) return;
      S.input = text;
      const code = fb.normalizeTourCode(text);
      if (!code) { say('大会コードは6文字です'); return; }
      busy('探しています…', async () => { await T(fb.joinTour(code, myName())); S.busy = false; if (S.code === code) say(''); else enter(code); });
    },
    start() {
      const n = Object.keys(S.tour.players).length;
      if (n < TOUR.min) return;
      if (n > TOUR.max) { say(`${TOUR.max}人までです`); return; }
      openModal({ title: '大会を始める', confirmation: true, body: el('p', null, `${n}人で始めます。始めた後は、もう参加できません`), actions: [
        { label: 'やめる' },
        { label: '始める', primary: true, onClick: () => busy('始めています…', async () => {
          // 作った後に通信の設定を入れた人のために、始める前にも書く(参加者が始まった知らせで読みに来るので先に)
          await T(fb.setTourTurn(S.code, ctx.loadTurn())).catch(() => {});
          // 組はサーバーの最新の参加者から作る(確かめている間に入った人も入る)
          const got = await T(fb.startTour(S.code, ids => {
            if (ids.length < TOUR.min || ids.length > TOUR.max) throw Object.assign(new Error('size'), { code: 'tour-size' });
            const seed = Math.floor(Math.random() * 2 ** 31);
            return { seed, groups: makeGroups(ids, seed) };
          }));
          S.busy = false; say(got !== n ? `${got}人で始めました` : '');
        }) },
      ] });
    },
    kick(uid) {
      const nm = S.tour.players[uid] || '？';
      openModal({ title: '参加者を外す', confirmation: true, body: el('p', null, `${nm}さんを大会から外しますか？`), actions: [
        { label: 'やめる' },
        { label: '外す', primary: true, onClick: () => busy('外しています…', async () => { await T(fb.leaveTour(S.code, uid)); S.busy = false; say(''); }) },
      ] });
    },
    quit() {
      openModal({ title: '大会から抜ける', confirmation: true, body: el('p', null, 'この大会から抜けます。始まる前なら、コードを入れてまた参加できます'), actions: [
        { label: 'やめる' },
        { label: '抜ける', primary: true, onClick: () => busy('抜けています…', async () => { await T(fb.leaveTour(S.code, S.uid)); S.busy = false; S.msg = ''; forget(); }) },
      ] });
    },
    leave() {
      openModal({ title: 'この大会を閉じる', confirmation: true, body: el('p', null, 'この端末で大会の画面を閉じます。コードを入れれば、また戻れます'), actions: [
        { label: 'やめる' }, { label: '閉じる', primary: true, onClick: () => { S.msg = ''; forget(); } },
      ] });
    },
    play(m) {
      if (!canEdit()) return;
      audio?.playSe('se-tap');
      const keep = S.pick?.match.mid === m.mid ? S.pick.ids : [];
      S.pick = { match: m, ids: keep, manager: S.pick?.match.mid === m.mid ? S.pick.manager : DEFAULT_MANAGER }; S.view = 'pick'; S.msg = ''; render();
    },
    selectManager(id) {
      S.pick.manager = id;
      render();
    },
    toggle(id) {
      const ids = S.pick.ids;
      audio?.playSe('se-tap');
      if (ids.includes(id)) S.pick.ids = ids.filter(x => x !== id);
      else if (ids.length < 3) S.pick.ids = [...ids, id];
      else { say('3体まで。外してから入れてください'); return; }
      S.msg = ''; render();
    },
    decide() {
      const { match: m, ids } = S.pick;
      const problem = teamProblem(ids, usedChars(planOf(S.tour, S.matches), S.uid));
      if (problem) { say(problem); return; }
      if (S.matches[m.mid]?.result) { S.pick = null; S.view = 'board'; say('この試合はもう終わっています'); return; }
      audio?.playSe('se-tap');
      if (m.a === S.uid) {
        S.busy = true; render();
        freshTurn().then(() => { S.busy = false; if (!closed && S.pick?.match === m) hostRoom(m, ids); else render(); });
        return;
      }
      freshTurn();   // 相手が設定を送ってこないときのために(待たない)
      const live = S.matches[m.mid];
      if (live?.room && !S.failedRooms.has(live.room)) { joinRoom(live); return; }
      S.view = 'wait'; S.msg = ''; S.retry = !!live?.room; setWaiting(m, true); render();
    },
    retry() {
      const live = S.matches[S.pick?.match.mid];
      if (live?.room) { S.failedRooms.delete(live.room); joinRoom(live); }
    },
    forfeit(m) {
      const name = uid => S.tour.players[uid] || '？';
      const win = winner => () => busy('記録しています…', async () => {
        const written = await T(fb.forfeit(S.code, m.mid, { a: m.a, b: m.b, winner }));
        S.busy = false; say(written ? '' : 'この試合はもう記録されています');
      });
      const playing = liveState(S.matches[m.mid]) === 'playing';
      const text = playing
        ? `${name(m.a)} vs ${name(m.b)}\nこの試合は対戦中かもしれません。不戦勝にすると、対戦の結果は記録されません。\nどちらを勝ちにしますか？`
        : `${name(m.a)} vs ${name(m.b)}\nどちらを勝ちにしますか？`;
      openModal({ title: playing ? '対戦中の試合を不戦勝にする' : '不戦勝にする', confirmation: true, body: el('p', null, text), actions: [
        { label: 'やめる' },
        { label: name(m.a), onClick: win(m.a) },
        { label: name(m.b), onClick: win(m.b) },
      ] });
    },
    claim() {
      if (!canEdit()) return;
      const ranks = finalRanks(S.tour, resultsOf(S.matches));
      const rank = ranks.indexOf(S.uid) + 1;
      if (rank < 1) return;
      const r = claimReward(getSave(), S.code, rank, ranks.length);
      if (!r.reward) { render(); return; }
      if (!setSave(r.save).ok) return;
      audio?.playSe('se-tap');
      toast(`${rank}位の報酬 ${rewardText(r.reward)} を受け取りました`);
      render();
    },
  };
  function handleBack() {
    if (S.view === 'pick' || S.view === 'wait') {
      if (S.view === 'wait' && S.pick) setWaiting(S.pick.match, false);
      S.view = 'board'; S.msg = ''; S.retry = false; render(); return true;
    }
    return false;
  }

  S.busy = false;
  redraw = render;
  render();
  send.flush();   // 前に送れなかった結果(見張りが届く前でも送る)
  fb.connect().then(({ uid }) => { if (closed) return; S.uid = uid; watch(); syncMatchWatch(); render(); })
    .catch(() => say('通信できません。電波を確かめてください'));
  return {
    refresh() { render(); },
    handleBack,
    close() { closed = true; stopWatch(); if (redraw === render) redraw = null; },
  };
}
