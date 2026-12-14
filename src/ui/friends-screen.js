import * as fb from '../net/firebase.js';
import { CHARACTERS } from '../data/characters.js';
import { rankOf, MODES } from '../game/profile.js';
import { profileBadge } from './profile-screen.js';
import { makeFriendCode, normalizeFriendCode, formatCode, cleanName, pairId, isOnline, defenseOf, validDefense, tally, recordText, inviteFresh, HEARTBEAT_MS, NAME_MAX } from '../game/friends.js';

// フレンド画面と、裏で動く部分(最後に開いた時刻・防衛編成の送信、申し込みの受け取り)。2026-12-14
// 一度プロフィールを作った端末だけ、アプリを開いたときに自動でつなぐ
const ON_KEY = 'cb-friends';
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ERR = e => {
  const c = e?.code || '';
  if (c.includes('popup-blocked')) return 'ポップアップが止められました。もう一度押してください';
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return '連携をやめました';
  if (c.includes('unavailable') || c.includes('network')) return '通信できません。電波を確かめてください';
  if (c.includes('permission')) return 'サーバーに断られました(設定を確かめてください)';
  return 'うまくいきませんでした' + (c ? `(${c})` : '');
};

export function createFriends({ show, getSave, setSave, audio, storage, canPopup, onTeamBattle, onRealtime, onAccept }) {
  let uid = null, google = false, profile = null, booted = null;
  let beat = null, unwatch = null, lastDefense = '';
  let list = [];   // [{ uid, name, seen, defense, record }]
  const enabled = () => { try { return storage?.getItem(ON_KEY) === '1'; } catch { return false; } };
  const enable = () => { try { storage?.setItem(ON_KEY, '1'); } catch { /* 無視 */ } };
  const msg = t => { $('fr-msg').textContent = t; };

  // ---- 裏で動く部分 ----
  async function heartbeat() {
    if (!profile || document.hidden) return;
    const s = getSave(), d = defenseOf(s);
    const key = JSON.stringify(d);
    // プロフィール(アイコン・一言・ランク・勝敗)もフレンドに見せる
    const pub = { icon: s.profile.icon, comment: s.profile.comment, rank: rankOf(s.playerExp).rank, records: Object.fromEntries(MODES.map(m => [m, s.records[m]])) };
    const data = { seen: Date.now(), pub };
    if (s.profile.name && s.profile.name !== profile.name) { data.name = s.profile.name; profile = { ...profile, name: s.profile.name }; }
    if (key !== lastDefense) data.defense = d;
    try { await fb.saveProfile(data); if (data.defense !== undefined) lastDefense = key; } catch { /* 次の回にやり直す */ }
  }
  let shown = null;   // 今出している申し込みの id
  function onInvites(all) {
    const now = Date.now();
    const inv = all.find(i => inviteFresh(i, now));
    if (!inv) { if (shown && !all.some(i => i.id === shown && i.state === 'wait')) hideInvite(); return; }
    if (shown === inv.id || !canPopup()) return;
    shown = inv.id;
    audio?.playSe('se-tap');
    const box = $('fr-invite');
    $('fr-invite-text').textContent = `${inv.fromName || 'フレンド'}さんから対戦の申し込み`;
    box.hidden = false;
    $('fr-invite-ok').onclick = async () => {
      hideInvite();
      try { await fb.setInvite(inv.id, 'ok'); } catch { /* 相手は部屋で待っている。入れれば始まる */ }
      onAccept({ uid: inv.from, name: inv.fromName || 'フレンド', room: inv.room, me: uid });
    };
    $('fr-invite-no').onclick = () => { hideInvite(); fb.setInvite(inv.id, 'no').catch(() => {}); };
    setTimeout(() => { if (shown === inv.id) hideInvite(); }, Math.max(0, inv.at + 60000 - now));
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
    enable();
    clearInterval(beat);
    beat = setInterval(heartbeat, HEARTBEAT_MS);
    heartbeat();
    unwatch?.();
    unwatch = await fb.watchInvites(onInvites);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) heartbeat(); });

  // ---- 画面 ----
  function renderMe() {
    const box = $('fr-me');
    if (!profile) {
      const inp = el('input', 'fr-name-in');
      inp.maxLength = NAME_MAX; inp.placeholder = `名前(${NAME_MAX}文字まで)`; inp.value = getSave().profile.name;
      const go = el('button', 'primary', 'はじめる');
      go.onclick = () => createProfile(inp.value);
      box.replaceChildren(el('div', 'fr-lead', 'フレンドに表示する名前を決めてください'), inp, go);
      $('fr-add-row').hidden = true;
      return;
    }
    $('fr-add-row').hidden = false;
    const name = el('div', 'fr-name');
    name.append(el('b', null, profile.name), (() => { const b = el('button', 'fr-small', '変更'); b.onclick = rename; return b; })());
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
      for (let i = 0; i < 5 && !code; i++) { const c = makeFriendCode(Math.random); if (await fb.claimCode(c)) code = c; }
      if (!code) { msg('コードを作れませんでした。もう一度押してください'); return; }
      profile = { name, code, seen: Date.now(), defense: defenseOf(getSave()) };
      if (!getSave().profile.name) setSave({ ...getSave(), profile: { ...getSave().profile, name } });
      await fb.saveProfile(profile);
      lastDefense = JSON.stringify(profile.defense);
      await startBackground();
      msg('フレンドコードを相手に送ると、フレンドになれます');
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
        await fb.saveProfile({ name }); profile = { ...profile, name };
        setSave({ ...getSave(), profile: { ...getSave().profile, name } });   // プロフィールの名前と同じにする
        msg('名前を変えました');
      } catch (e) { msg(ERR(e)); }
      renderMe();
    };
    const cancel = el('button', 'fr-small', 'やめる');
    cancel.onclick = renderMe;
    box.replaceChildren(el('div', 'fr-lead', '新しい名前'), inp, ok, cancel);
  }

  async function linkGoogle() {
    msg('Google のログイン画面を開いています…');
    try {
      const r = await fb.linkGoogle();
      google = true;
      if (r.switched) {
        // 前に連携したアカウントに戻った: そちらのプロフィールとフレンドを使う
        uid = r.uid;
        profile = await fb.getProfile(uid);
        lastDefense = '';
        if (profile) await startBackground();
        msg(profile ? '前に連携したアカウントに切り替えました(フレンドと記録が戻りました)' : '連携しました。名前を決めてください');
      } else msg('Google と連携しました。機種変更しても、Google でログインし直せば戻せます');
      render();
    } catch (e) { msg(ERR(e)); }
  }

  async function addByCode() {
    const code = normalizeFriendCode($('fr-code-in').value);
    if (!code) { msg('フレンドコードは8文字です'); return; }
    if (code === profile.code) { msg('自分のコードです'); return; }
    msg('探しています…');
    try {
      const fid = await fb.lookupCode(code);
      if (!fid) { msg('そのコードの人が見つかりません'); return; }
      if (list.some(f => f.uid === fid)) { msg('もうフレンドです'); return; }
      await fb.addFriend(fid);
      $('fr-code-in').value = '';
      msg('フレンドになりました');
      await loadList();
    } catch (e) { msg(ERR(e)); }
  }

  async function loadList() {
    const ids = await fb.friendIds();
    list = await Promise.all(ids.map(async fid => {
      const [p, rs] = await Promise.all([fb.getProfile(fid).catch(() => null), fb.results(pairId(uid, fid)).catch(() => [])]);
      return { uid: fid, name: p?.name || '(名前なし)', seen: p?.seen, pub: p?.pub || {}, defense: validDefense(p?.defense) ? p.defense : null, record: tally(rs, uid) };
    }));
    list.sort((a, b) => (b.seen || 0) - (a.seen || 0));
    renderList();
  }

  function renderList() {
    const box = $('fr-list');
    if (!profile) { box.replaceChildren(el('p', 'empty', '名前を決めると、フレンドコードが作られます')); return; }
    if (!list.length) { box.replaceChildren(el('p', 'empty', 'まだフレンドがいません。フレンドコードを送り合って追加しましょう')); return; }
    const now = Date.now();
    box.replaceChildren(...list.map(f => {
      const on = isOnline(f.seen, now);
      const row = el('div', 'fr-row');
      const head = el('div', 'fr-head');
      const pub = f.pub;
      const badge = profileBadge({ name: f.name, icon: typeof pub.icon === 'string' && CHARACTERS[pub.icon] ? pub.icon : '' }, Number.isInteger(pub.rank) ? pub.rank : 1);
      head.append(el('span', 'fr-dot' + (on ? ' on' : ''), ''), badge, el('span', 'fr-on', on ? 'オンライン' : 'オフライン'));
      if (typeof pub.comment === 'string' && pub.comment) head.append(el('span', 'fr-cm', `「${pub.comment.slice(0, 20)}」`));
      const team = el('div', 'fr-team', f.defense
        ? `編成: ${f.defense.fighters.map(x => CHARACTERS[x.charId].name + (CHARACTERS[x.charId].rank === 'SSR' ? '(SSR)' : '')).join('・')}  戦闘力 ${f.defense.power}`
        : '編成: まだありません');
      const rec = el('div', 'fr-rec', `リアルタイム ${recordText(f.record.rt)} ・ 編成戦 ${recordText(f.record.team)}`);
      const btns = el('div', 'fr-btns');
      const rt = el('button', 'primary', '対戦を申し込む');
      rt.disabled = !on;
      rt.onclick = () => onRealtime({ uid: f.uid, name: f.name, me: uid, myName: profile.name });
      const tb = el('button', 'primary', '編成と戦う');
      tb.disabled = !f.defense;
      tb.onclick = async () => {
        msg('相手の最新の編成を読んでいます…');
        try {
          const p = await fb.getProfile(f.uid);
          if (!validDefense(p?.defense)) { msg('相手の編成がありません'); return; }
          msg('');
          onTeamBattle({ uid: f.uid, name: p.name || f.name, me: uid, defense: p.defense });
        } catch (e) { msg(ERR(e)); }
      };
      let sure = false;
      const rm = el('button', 'fr-small', '解除');
      rm.onclick = async () => {
        if (!sure) { sure = true; rm.textContent = '本当に解除'; return; }
        try { await fb.removeFriend(f.uid); msg(`${f.name}さんをフレンドから外しました`); await loadList(); } catch (e) { msg(ERR(e)); }
      };
      btns.append(rt, tb, rm);
      row.append(head, team, rec, btns);
      return row;
    }));
  }

  function render() { renderMe(); renderList(); if (profile) loadList().catch(e => msg(ERR(e))); }

  $('fr-add').onclick = addByCode;
  $('fr-back').onclick = () => { show('home'); };
  $('fr-reload').onclick = () => { if (profile) { msg(''); loadList().catch(e => msg(ERR(e))); } };

  return {
    // 前にプロフィールを作った端末なら、開いたときに自動でつなぐ
    init() { if (enabled()) boot().catch(() => {}); },
    async open() {
      show('friends');
      msg('つないでいます…');
      $('fr-me').replaceChildren();
      $('fr-list').replaceChildren();
      try { await boot(); msg(''); render(); } catch (e) { msg(ERR(e)); }
    },
    reopen() { show('friends'); if (profile) { renderMe(); loadList().catch(() => {}); } },
    myName: () => profile?.name || '',
    myCode: () => profile?.code || '',
    heartbeat,
  };
}
