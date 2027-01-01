import { readText, writeText } from '../game/prefs.js';
import { openModal } from './modal.js';
import * as fb from '../net/firebase.js';
import { pubOf, pubBadge } from './raid-net.js';
import { makeFriendCode, normalizeFriendCode, formatCode, cleanName, isOnline, lastSeenText, friendOrder, lastActive, inviteNotice, inviteFresh, inviteStale, HEARTBEAT_MS, LIST_REFRESH_MS, NAME_MAX } from '../game/friends.js';
import { $, el } from './dom.js';

// フレンド画面と、裏で動く部分(最後に開いた時刻の送信、申し込みの受け取り)。2026-12-14
// 2026-12-16 セーブのクラウド化から、起動時に必ずつなぐ(前の「フレンド機能を使った端末か」の印 cb-friends は消す)
const OLD_ON_KEY = 'cb-friends';
// 画面で待つ通信の上限。Firestore の書き込みは圏外だと終わらないので、「探しています…」のまま止まらないように時間切れにする
const NET_MS = 12000;
const T = p => fb.withTimeout(p, NET_MS);
const ERR = e => {
  const c = e?.code || '';
  if (c.includes('popup-blocked')) return 'ポップアップが止められました。もう一度押してください';
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return '連携をやめました';
  if (c.includes('unavailable') || c.includes('network')) return '通信できません。電波を確かめてください';
  if (c === 'unsynced') return 'まだ送れていないデータがあります。電波のよい所で、もう一度ためしてください';
  if (c.includes('permission')) return 'サーバーに断られました(設定を確かめてください)';
  // どれにも当てはまらないとき: 次にすることまで書く(2026-12-16 レビュー)
  return 'フレンド機能につながりませんでした。電波を確かめて「更新」を押してください' + (c ? `(${c})` : '');
};

export function createFriends({ getSave, setSave, audio, storage, canPopup, nameLocked = () => false, onBeforeSwitch = async () => {}, onSwitchFailed = () => {}, onSwitched = () => {}, onRealtime, onAccept, onBack, onArena = () => {}, onRequests = () => {} }) {
  let uid = null, google = false, profile = null, booted = null;
  let beat = null, unwatch = null;
  let list = [];   // [{ uid, name, seen, last, pub }] / 承認待ち: { uid, pending: true, code }
  let reqs = [];   // 自分あての申請 [{ uid, name }]
  let loaded = false;   // 一覧を一度でも読めたか(読む前に「まだフレンドがいません」と出して、消えたように見せない)
  const names = new Map();   // uid → 名前(申し込みの表示に使う。申し込みに書かれた名前は信用しない)
  try { storage?.removeItem(OLD_ON_KEY); } catch { /* 無視 */ }
  const msg = t => { $('fr-msg').textContent = t; };

  // ---- 裏で動く部分 ----
  async function heartbeat() {
    if (!profile || document.hidden) return;
    const s = getSave();
    // プロフィール(アイコン・一言・ランク・勝敗)もフレンドに見せる
    // 称号(2026-12-17)。Firestore のルールに title を足して公開済み
    const pub = pubOf(s);
    const now = Date.now();
    const data = { seen: now, last: now, pub };   // last は閉じても残す(最終ログイン)
    if (s.profile.name && s.profile.name !== profile.name) { data.name = s.profile.name; profile = { ...profile, name: s.profile.name }; }
    try { await fb.saveProfile(data); } catch { /* 次の回にやり直す */ }
  }
  let shown = null;   // 今出している申し込みの id
  async function nameOf(fid) {
    if (names.has(fid)) return names.get(fid);
    const p = await fb.getProfile(fid).catch(() => null);   // フレンドでなければ読めない
    if (p?.name) names.set(fid, p.name);
    return p?.name || null;
  }
  // 古い申し込み(返事をした・期限切れ)は受けた側でも消す(通信の設定を残さないように)
  const dropped = new Set();
  const dropLater = id => setTimeout(() => { if (!dropped.has(id)) { dropped.add(id); fb.dropInvite(id).catch(() => {}); } }, 10000);
  let invites = [], requestCount = 0;
  function updateArena() {
    const now = Date.now();
    const online = profile && loaded ? list.filter(f => !f.pending && isOnline(f.seen, now)) : null;
    const waiting = invites.filter(i => inviteFresh(i, now) && list.some(f => !f.pending && f.uid === i.from));
    onArena(online, requestCount + waiting.length);
  }
  function reportRequests(count) {
    requestCount = count;
    onRequests(count);
    updateArena();
  }
  async function onInvites(all) {
    invites = all;
    updateArena();
    const now = Date.now();
    for (const i of all) if (!dropped.has(i.id) && inviteStale(i, now)) { dropped.add(i.id); fb.dropInvite(i.id).catch(() => {}); }
    const inv = all.find(i => inviteFresh(i, now));
    if (!inv) { if (shown && !all.some(i => i.id === shown && i.state === 'wait')) hideInvite(); return; }
    if (shown === inv.id || !canPopup()) return;
    const name = await nameOf(inv.from);
    if (!name || shown === inv.id || !canPopup()) return;   // フレンドでない人からの申し込みは出さない
    shown = inv.id;
    audio?.playSe('se-tap');
    const { deep, text } = inviteNotice(name, inv);
    $('fr-invite-text').textContent = text;
    $('fr-invite').hidden = false;
    $('fr-invite-ok').onclick = async () => {
      hideInvite();
      if (!canPopup()) { fb.setInvite(inv.id, 'no').catch(() => {}); dropLater(inv.id); return; }   // 対戦中などは受けない
      try { await fb.setInvite(inv.id, 'ok'); } catch { /* 相手は部屋で待っている。入れれば始まる */ }
      dropLater(inv.id);
      onAccept({ deep, uid: inv.from, name, room: inv.room, me: uid, turn: { app: inv.turnApp || '', key: inv.turnKey || '' } });
    };
    $('fr-invite-no').onclick = () => { hideInvite(); fb.setInvite(inv.id, 'no').catch(() => {}); dropLater(inv.id); };
    setTimeout(() => { if (shown === inv.id) hideInvite(); }, Math.min(60000, Math.max(0, inv.at + 60000 - now)));
  }
  function hideInvite() { shown = null; $('fr-invite').hidden = true; }

  async function boot() {
    booted ??= (async () => {
      const c = await fb.connect();
      uid = c.uid; google = c.google;
      profile = await fb.getProfile(uid);
      if (profile) startBackground();
    })();
    booted.catch(() => { booted = null; });
    return booted;
  }
  async function startBackground() {
    clearInterval(beat);
    beat = setInterval(heartbeat, HEARTBEAT_MS);
    heartbeat();
    if ($('arena').hidden) countRequests();
    else refreshShown();
    unwatch?.();
    unwatch = await fb.watchInvites(onInvites);
  }
  // 自分あての申請(まだフレンドでない人から)の数をホームの印に出す。読むのは起動時・一覧を読んだとき・ホームに戻ったとき(1分に1回まで)
  const pendingOf = (mine, rq) => rq.filter(q => !mine.some(m => m.uid === q.uid));
  let countedAt = 0;
  async function countRequests() {
    if (!profile) return;
    countedAt = Date.now();
    try {
      const [mine, rq] = await Promise.all([fb.friendIds(), fb.requests()]);
      reportRequests(pendingOf(mine, rq).length);
    } catch { /* 数が出ないだけ */ }
  }
  // 画面を裏に回したら、すぐオフラインにする(最後の知らせから90秒オンラインのまま残らないように)
  const goAway = () => { if (profile) fb.saveProfile({ seen: 0 }).catch(() => {}); };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { heartbeat(); refreshShown(); } else goAway();
  });
  window.addEventListener('pagehide', goAway);
  // フレンド画面を開いている間は一覧を読み直す(開いたときのオンライン表示のまま古くならないように)
  const refreshShown = () => { if (profile && !document.hidden && (!$('friends').hidden || !$('arena').hidden)) loadList().catch(() => {}); };
  setInterval(refreshShown, LIST_REFRESH_MS);

  // ---- 画面 ----
  function renderMe() {
    const box = $('fr-me');
    if (!profile) {
      const inp = el('input', 'fr-name-in');
      inp.maxLength = NAME_MAX; inp.placeholder = `名前(${NAME_MAX}文字まで)`; inp.value = getSave().profile.name;
      if (nameLocked()) inp.readOnly = true;   // ログインの名前のまま
      const go = el('button', 'primary', 'はじめる');
      go.onclick = () => createProfile(inp.value);
      box.replaceChildren(el('div', 'fr-lead', 'フレンドに表示する名前を決めてください'), inp, go);
      $('fr-add-row').hidden = true;
      return;
    }
    $('fr-add-row').hidden = false;
    const name = el('div', 'fr-name');
    // 名前+パスワードを設定した人は、名前を変えられない(ログインの ID が名前で決まるため。2026-12-16)
    name.append(el('b', null, profile.name), ...(nameLocked() ? [] : [(() => { const b = el('button', 'fr-small', '変更'); b.onclick = rename; return b; })()]));
    const code = el('div', 'fr-code');
    const copy = el('button', 'fr-small', 'コピー');
    copy.onclick = async () => { try { await navigator.clipboard.writeText(formatCode(profile.code)); msg('フレンドコードをコピーしました'); } catch { msg(formatCode(profile.code)); } };
    code.append(el('span', null, 'フレンドコード'), el('b', null, formatCode(profile.code)), copy);
    const g = el('button', 'fr-small fr-google' + (google ? ' done' : ''), google ? 'Google と連携済み' : 'Google と連携');
    g.disabled = google;
    g.onclick = linkGoogle;
    box.replaceChildren(name, code, g);
  }

  async function createProfile(raw) {
    const name = cleanName(raw);
    if (!name) { msg('名前を入れてください'); return; }
    msg('準備しています…');
    try {
      let code = '';
      for (let i = 0; i < 5 && !code; i++) { const c = makeFriendCode(Math.random); if (await T(fb.claimCode(c))) code = c; }
      if (!code) { msg('コードを作れませんでした。もう一度押してください'); return; }
      // 保存が通ってから「作れた」にする(失敗したのに名前とコードが出て、サーバーには無いままにならないように)
      const next = { name, code, seen: Date.now() };
      try { await T(fb.saveProfile(next)); } catch (e) {
        // 時間切れは後から届いていることがあるので、サーバーを読んで確かめる
        if (e?.code !== 'network-timeout') throw e;
        const got = await T(fb.getProfile(uid)).catch(() => null);
        if (got?.code !== code) throw e;
      }
      profile = next;
      if (!getSave().profile.name) setSave({ ...getSave(), profile: { ...getSave().profile, name } });
      await startBackground();
      msg('');
      render();
    } catch (e) { msg(ERR(e)); }
  }

  function rename() {
    const box = $('fr-me');
    const inp = el('input', 'fr-name-in');
    inp.maxLength = NAME_MAX; inp.value = profile.name;
    const ok = el('button', 'primary', '決める');
    ok.onclick = async () => {
      const name = cleanName(inp.value);
      if (!name) { msg('名前を入れてください'); return; }
      try {
        await T(fb.saveProfile({ name })); profile = { ...profile, name };
        // プロフィールの名前と同じにする。サーバーの名前は変わっているので、セーブに書けなくても下で表示を描き直す
        if (setSave({ ...getSave(), profile: { ...getSave().profile, name } }).ok) msg('名前を変えました');
      } catch (e) { msg(ERR(e)); }
      renderMe();
    };
    const cancel = el('button', 'fr-small', 'やめる');
    cancel.onclick = renderMe;
    box.replaceChildren(el('div', 'fr-lead', '新しい名前'), inp, cancel, ok);   // いいえを左、はいを右(2026-12-20)
  }

  async function linkGoogle() {
    msg('Google のログイン画面を開いています…');
    try {
      const r = await fb.linkGoogle('friends', formatCode(profile.code));
      if (r.conflict) {
        // その Google は別のアカウント(前の端末など)で連携済み。切り替えると、この端末のフレンド・記録・コードからは離れる
        const ok = confirm(fb.friendSwitchMessage(formatCode(profile.code)));
        if (!ok) { msg('切り替えをやめました'); return; }
        await onBeforeSwitch();
        try { await fb.switchTo(r.conflict); } catch (e) { onSwitchFailed(); throw e; }
        msg('切り替えました。そのアカウントのデータを読み込みます…');
        onSwitched();   // 2026-12-16 セーブのクラウド化: 開き直して、切り替えた先のセーブとフレンドを読み込む
        return;
      } else { google = true; msg('Google と連携しました'); }
      render();
    } catch (e) { msg(ERR(e)); }
  }

  async function addByCode() {
    const code = normalizeFriendCode($('fr-code-in').value);
    if (!code) { msg('フレンドコードは8文字です'); return; }
    if (code === profile.code) { msg('自分のコードです'); return; }
    msg('探しています…');
    try {
      const fid = await T(fb.lookupCode(code));
      if (!fid) { msg('そのコードの人が見つかりません'); return; }
      const had = list.find(f => f.uid === fid);
      if (had) { msg(had.pending ? '承認待ちです' : 'もうフレンドです'); return; }
      if (reqs.some(q => q.uid === fid)) { await T(fb.acceptRequest(fid)); msg('フレンドになりました'); }
      else { await T(fb.addFriend(fid, code, profile.name)); msg('申請しました'); }
      $('fr-code-in').value = '';
      await loadList();
    } catch (e) { msg(ERR(e)); }
  }

  async function loadList() {
    const [mine, rq] = await T(Promise.all([fb.friendIds(), fb.requests().catch(() => [])]));
    // 申請は新しい順に 20 件まで(大量に来ても画面が埋まらないように)
    reportRequests(pendingOf(mine, rq).length);
    reqs = pendingOf(mine, rq).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 20)
      .map(q => ({ uid: q.uid, name: cleanName(q.name) || '(名前なし)' }));
    list = await T(Promise.all(mine.map(async ({ uid: fid, code }) => {
      if (!(await fb.isMutual(fid).catch(() => false))) return { uid: fid, pending: true, code };   // 相手がまだ承認していない
      const p = await fb.getProfile(fid).catch(() => null);
      if (p?.name) names.set(fid, p.name);
      return { uid: fid, name: p?.name || '(名前なし)', seen: p?.seen, last: p?.last, pub: p?.pub || {} };
    })));
    list.sort(friendOrder);
    loaded = true;
    updateArena();
    if (!$('friends').hidden) renderList();
  }

  function showFriend(f, badge, comment) {
    const now = Date.now();
    const status = isOnline(f.seen, now) ? 'オンライン' : '最終ログイン　' + (lastSeenText(lastActive(f), now) || '不明');
    openModal({
      title: f.name,
      body: [badge.cloneNode(true), el('p', null, comment || '一言は未設定'), el('p', null, status)],
      actions: [{ label: 'もどる' }, { label: '解除', onClick: () => {
        openModal({
          title: 'フレンド解除', confirmation: true,
          body: f.name + 'さんをフレンドから外しますか？',
          actions: [{ label: 'いいえ' }, { label: 'はい', danger: true, onClick: async () => {
            try {
              await T(fb.removeFriend(f.uid));
              msg(f.name + 'さんをフレンドから外しました');
              await loadList();
            } catch (e) { msg(ERR(e)); }
          } }],
        });
      } }],
    });
  }

  function offerMatch(f) {
    const key = 'cb-friend-deep';
    let deep = readText(storage, key) === '1';
    // 深層解放の なし/あり は1本のスイッチ(申し込むボタンと色を分ける。2027-01-01)
    const row = el('div', 'fr-deep');
    const sw = el('div', 'fr-deep-sw');
    const choices = [el('button', 'fr-deep-opt', 'なし'), el('button', 'fr-deep-opt deep', 'あり')];
    function select(value) {
      deep = value;
      choices.forEach((button, i) => {
        const selected = deep === (i === 1);
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
    }
    choices.forEach((button, i) => { button.onclick = () => select(i === 1); });
    select(deep);
    sw.append(...choices);
    row.append(el('span', 'fr-deep-label', '深層解放'), sw);
    const body = row;
    openModal({ title: f.name + 'さんに対戦を申し込む', body, actions: [
      { label: 'やめる' },
      { label: '申し込む', primary: true, onClick: () => {
        writeText(storage, key, deep ? '1' : '0');
        onRealtime({ uid: f.uid, name: f.name, me: uid, myName: profile.name, deep });
      } },
    ] });
  }

  function renderList() {
    const box = $('fr-list');
    $('fr-requests').replaceChildren();
    if (!profile) { box.replaceChildren(); return; }
    if (!loaded) { box.replaceChildren(el('p', 'empty', 'フレンドを読み込んでいます…')); return; }
    if (!list.length && !reqs.length) { box.replaceChildren(el('p', 'empty', 'フレンドがいません')); return; }
    const now = Date.now();
    // 自分あての申請(承認 / 断る)
    const reqRows = reqs.map(q => {
      const row = el('div', 'fr-req');
      const ok = el('button', 'primary', '承認'), no = el('button', 'fr-small', '断る');
      ok.onclick = async () => { try { await T(fb.acceptRequest(q.uid)); msg(`${q.name}さんとフレンドになりました`); await loadList(); } catch (e) { msg(ERR(e)); } };
      no.onclick = async () => { try { await T(fb.declineRequest(q.uid)); msg('申請を断りました'); await loadList(); } catch (e) { msg(ERR(e)); } };
      row.append(el('span', null, q.name), no, ok);
      return row;
    });
    if (reqRows.length) $('fr-requests').append(el('b', null, '届いた申請'), ...reqRows);
    // 承認待ち(自分が申請した)
    const pendRows = list.filter(f => f.pending).map(f => {
      const row = el('div', 'fr-row fr-pend');
      const cancel = el('button', 'fr-small', '取り消す');
      cancel.onclick = async () => { try { await T(fb.removeFriend(f.uid)); msg('申請を取り消しました'); await loadList(); } catch (e) { msg(ERR(e)); } };
      row.append(el('span', null, '承認待ち　' + (f.code ? formatCode(f.code) : '—')), cancel);
      return row;
    });
    box.replaceChildren(...list.filter(f => !f.pending).map(f => {
      const on = isOnline(f.seen, now);
      const row = el('div', on ? 'fr-row online' : 'fr-row');
      const head = el('button', 'fr-head');
      const { badge, comment } = pubBadge(f.name, f.pub);
      const status = on ? 'オンライン' : lastSeenText(lastActive(f), now) || 'オフライン';
      head.append(el('span', 'fr-dot'), badge, el('span', 'fr-on', status), el('span', 'fr-cm', comment));
      head.onclick = () => showFriend(f, badge, comment);
      const rt = el('button', on ? 'primary' : '', '対戦を申し込む');
      rt.disabled = !on;
      rt.onclick = () => offerMatch(f);
      row.append(head, rt);
      return row;
    }), ...pendRows);
  }

  const loadFailed = e => { msg(ERR(e)); if (!loaded) $('fr-list').replaceChildren(el('p', 'empty', 'フレンドを読み込めませんでした。「更新」を押してください')); };
  function render() { renderMe(); renderList(); if (profile) loadList().catch(loadFailed); }

  $('fr-add').onclick = addByCode;
  $('fr-back').onclick = () => { onBack(); };   // 開いた所(ホーム・メニュー・バトルの入口)に戻る
  $('fr-reload').onclick = () => { if (profile) { msg(''); loadList().catch(loadFailed); } };

  return {
    // 前にプロフィールを作った端末なら、開いたときに自動でつなぐ
    init() { boot().catch(() => {}); },   // アカウントの連携が済んでから呼ぶ(起動時に必ずつなぐ)
    refreshShown,
    countRequests() { if (Date.now() - countedAt > 60 * 1000) countRequests(); },
    async open() {
      msg('つないでいます…');
      $('fr-me').replaceChildren();
      $('fr-list').replaceChildren();
      $('fr-requests').replaceChildren();
      const booting = boot();
      try { await T(booting); msg(''); render(); } catch (e) {
        msg(ERR(e));
        // 時間切れのあとでつながったら、そのまま出す(開き直さなくてよいように)
        if (e?.code === 'network-timeout') booting.then(() => { msg(''); render(); }).catch(() => {});
      }
    },
    myUid: () => uid || '',
    myName: () => profile?.name || '',
    myCode: () => profile?.code || '',
    hideInvite,
    // 申し込みを出せなかった画面(対戦中など)から戻ったとき、最後に受け取った申し込みで出し直す
    recheckInvites() { if (profile) onInvites(invites).catch(() => {}); },
    heartbeat,
  };
}
