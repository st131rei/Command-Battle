import * as fb from '../net/firebase.js';
import { PASSWORD_MIN, authMessage, cleanLoginName } from '../net/account.js';
import { decide, cloudDoc, createSyncer, deviceId, loadSync, writeSync } from '../game/sync.js';
import { PROFILE_NAME_MAX } from '../game/profile.js';
import { openModal } from './modal.js';
import { $, el } from './dom.js';

// セーブのクラウド化とアカウント連携(2026-12-16。設計: docs/superpowers/specs/2026-12-16-cloud-save-design.md)
// - 起動したら Firebase につなぎ、ログイン方法(Google / 名前+パスワード)が無ければ、閉じられない連携画面を出す
// - 連携が済んだら、クラウドと端末のどちらのセーブを使うか決め(game/sync.js の decide)、この端末を「今遊んでいる端末」にする
// - 遊んでいる間は、変更を 5 秒まとめて送る。ほかの端末で開かれたら「別の端末で開かれています」で止める
// - 前に連携した端末は、通信できなくても端末のセーブで遊べる(つながったら送る)
const CONNECT_TIMEOUT_MS = 12000;
const RETRY_MS = 30000;
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'network-timeout' })), ms))]);
// 失うと痛い操作(ガチャ・覚醒・深層解放など、石・雫・聖晶・覚醒石を使ったとき)は、待たずにすぐ送る
const spent = (a, b) => b.stones < a.stones || b.drops < a.drops || b.shards < a.shards || JSON.stringify(a.awakenStones) !== JSON.stringify(b.awakenStones);

export function createCloud({ storage, getSave, replaceSave, hasLocalSave, show, audio, onEnter, onNameChange = () => {} }) {
  const device = deviceId(storage);
  let info = { uid: '', google: false, password: false, any: false };
  let live = false;       // クラウドと同期している(この端末が今遊んでいる端末)
  let entered = false;    // ゲームに入った(ホームを出した)
  let unwatch = null, retry = null;
  let rec = loadSync(storage);

  const syncer = createSyncer({
    send: async () => {
      const doc = cloudDoc(getSave(), device, Date.now());
      try { await fb.writeCloudSave(doc); } catch (e) {
        if (String(e?.code || '').includes('permission')) block();   // 見張りより先に書き込みが断られた: ほかの端末が今遊んでいる端末
        throw e;
      }
      rec = { uid: info.uid, at: doc.at, dirty: syncer.dirty() };
      writeSync(storage, rec);
    },
  });

  // ---- 画面 ----
  const body = () => $('ac-body');
  const msgEl = () => $('ac-msg');
  const say = t => { if (msgEl()) msgEl().textContent = t; };
  function screen(title, ...parts) {
    body().replaceChildren(el('h2', null, title), ...parts, el('p', 'ac-msg', ''));
    body().lastChild.id = 'ac-msg';
    show('account');
  }
  const button = (text, cls, fn) => { const b = el('button', 'n-btn ' + (cls || ''), text); b.onclick = () => { audio?.playSe('se-tap'); fn(b); }; return b; };
  const busy = async (btns, fn) => { for (const b of btns) b.disabled = true; try { await fn(); } finally { for (const b of btns) b.disabled = false; } };
  const input = (type, placeholder, value = '', max = 64) => { const i = el('input', 'ac-in'); i.type = type; i.placeholder = placeholder; i.value = value; i.maxLength = max; i.autocomplete = type === 'password' ? 'current-password' : 'username'; i.autocapitalize = 'off'; i.spellcheck = false; return i; };

  function connecting(text = 'サーバーにつないでいます…') { screen('Command-Battle', el('p', 'ac-lead', text)); }
  function offline() {
    screen('通信できません', el('p', 'ac-lead', '電波を確かめてください。つながったら自動で進みます。'), button('もう一度ためす', 'primary', () => start()));
    clearTimeout(retry); retry = setTimeout(() => start(), RETRY_MS);
  }
  // 連携画面(閉じられない)。端末のセーブがあるか(今遊んでいる人か)で中身を変える
  function gate(mode = hasLocalSave() ? 'link' : 'login') {
    if (mode === 'link') {
      screen('アカウントの連携',
        el('p', 'ac-lead', 'セーブをサーバーに預けます。機種変更しても、ログインすれば同じデータで遊べます。'),
        el('p', 'ac-lead', 'どちらか(両方でもよい)を設定すると、ゲームに進めます。'),
        button('Google と連携する', 'primary', b => linkGoogle([b])),
        button('名前とパスワードを設定する', '', () => passwordForm('link')),
        ...(hasLocalSave() ? [] : [button('もどる', 'back', () => gate('login'))]));
    } else {
      screen('ようこそ',
        el('p', 'ac-lead', '前に遊んだことがあれば、ログインしてください。初めてなら「はじめから遊ぶ」。'),
        button('Google でログイン', 'primary', b => loginGoogle([b])),
        button('名前とパスワードでログイン', '', () => passwordForm('login')),
        button('はじめから遊ぶ', '', () => gate('link')));
    }
  }
  // 名前+パスワード。link: 今のアカウントに設定する / login: そのアカウントに入る
  function passwordForm(kind) {
    const name = input('text', `名前(${PROFILE_NAME_MAX}文字まで)`, kind === 'link' ? getSave().profile.name : '', PROFILE_NAME_MAX);
    const pw = input('password', `パスワード(${PASSWORD_MIN}文字以上)`);
    const pw2 = input('password', 'パスワード(もう一度)');
    if (kind === 'link') pw.autocomplete = pw2.autocomplete = 'new-password';
    const go = button(kind === 'link' ? '設定する' : 'ログイン', 'primary', b => submit([b]));
    const back = button('もどる', 'back', () => gate(kind === 'link' ? 'link' : 'login'));
    screen(kind === 'link' ? '名前とパスワードを設定' : '名前とパスワードでログイン',
      el('p', 'ac-lead', kind === 'link' ? '設定した名前は、あとから変えられません。パスワードは忘れないように控えてください。' : '設定した名前とパスワードを入れてください。'),
      name, pw, ...(kind === 'link' ? [pw2] : []), go, back);
    async function submit(btns) {
      const n = name.value.replace(/\s+/g, ' ').trim().slice(0, PROFILE_NAME_MAX);
      if (!cleanLoginName(n)) { say('名前を入れてください'); return; }
      if (pw.value.length < PASSWORD_MIN) { say(`パスワードは${PASSWORD_MIN}文字以上にしてください`); return; }
      if (kind === 'link' && pw.value !== pw2.value) { say('2つのパスワードが違います'); return; }
      say(kind === 'link' ? '設定しています…' : 'ログインしています…');
      await busy([...btns, back], async () => {
        try {
          if (kind === 'link') {
            info = await fb.linkPassword(n, pw.value);
            // 表示の名前もログインの名前にそろえる(この後は変えられない)
            replaceSave({ ...getSave(), profile: { ...getSave().profile, name: n } });
            onNameChange();
          } else info = await fb.signInPassword(n, pw.value);
          await afterLogin();
        } catch (e) { say(authMessage(e)); }
      });
    }
  }
  async function linkGoogle(btns) {
    say('Google の画面を開いています…');
    await busy(btns, async () => {
      try {
        const r = await fb.linkGoogle();
        if (r.conflict) {
          // その Google は別のアカウント(前の端末)で使われている: 切り替えると、そのアカウントのデータで遊ぶ
          openModal({ title: 'Google で前に遊んでいました', body: el('p', null, 'この Google は、別のデータに付いています。切り替えると、この端末のデータではなく、そのデータで遊びます。切り替えますか？'), actions: [
            { label: '切り替える', primary: true, onClick: async () => { try { await fb.switchTo(r.conflict); info = await fb.account(); await afterLogin(); } catch (e) { say(authMessage(e)); } } },
            { label: 'やめる' },
          ] });
          say('');
          return;
        }
        info = await fb.account();
        await afterLogin();
      } catch (e) { say(authMessage(e)); }
    });
  }
  async function loginGoogle(btns) {
    say('Google の画面を開いています…');
    await busy(btns, async () => {
      try { info = await fb.loginGoogle(); await afterLogin(); } catch (e) { say(authMessage(e)); }
    });
  }
  function block() {
    if (!live) return;
    live = false;
    syncer.stop();
    unwatch?.(); unwatch = null;
    screen('別の端末で開かれています',
      el('p', 'ac-lead', 'このアカウントは、ほかの端末(かブラウザ)で開かれています。遊べるのは、最後に開いた1台だけです。'),
      el('p', 'ac-lead', '「この端末で続ける」を押すと、サーバーのデータを読み込んで、この端末で続けます。'),
      button('この端末で続ける', 'primary', () => location.reload()));   // 開き直して、最初から同期をやり直す(対戦の途中なら「途中で閉じた」扱い)
  }
  function newer() {
    screen('新しい版のデータがあります', el('p', 'ac-lead', '新しい版のゲームでデータが保存されています。ページを読み込み直してください。'), button('読み込み直す', 'primary', () => location.reload()));
  }

  // ---- 同期 ----
  async function afterLogin() {
    if (!info.any) { gate(); return; }
    connecting('データを読み込んでいます…');
    let ok;
    try { ok = await openSync(); } catch {
      // サーバーのデータを読めなかった。前にこの端末でこのアカウントと同期していれば、端末のセーブで遊ぶ(つながったら送る)
      if (rec && rec.uid === info.uid) { playOffline(); return; }
      screen('つながりませんでした', el('p', 'ac-lead', 'サーバーのデータを読めませんでした。電波を確かめてください。'), button('もう一度ためす', 'primary', () => afterLogin()));
      return;
    }
    if (ok) enter();
  }
  function playOffline() {
    if (!entered) { entered = true; onEnter(); }
    clearTimeout(retry); retry = setTimeout(background, RETRY_MS);
    window.addEventListener('online', background, { once: true });
  }
  // 開いたとき(設計「開いたとき」): session と クラウドを読み、どちらを使うか決め、この端末を今遊んでいる端末にする
  async function openSync() {
    const [session, cloud] = await withTimeout(Promise.all([fb.readSession(), fb.readCloudSave()]), CONNECT_TIMEOUT_MS);
    const d = decide({ local: getSave(), cloud, sync: loadSync(storage), session, device, uid: info.uid });
    if (d.action === 'newer') { newer(); return false; }
    await fb.claimSession(device);
    if (d.action === 'adopt') replaceSave(d.save);
    else await fb.writeCloudSave(cloudDoc(getSave(), device, Date.now()));
    rec = { uid: info.uid, at: Date.now(), dirty: false };
    writeSync(storage, rec);
    live = true;
    syncer.resume();
    unwatch?.();
    unwatch = await fb.watchSession(s => { if (live && s && s.device !== device) block(); });
    return true;
  }
  function enter() {
    clearTimeout(retry);
    if (entered) { show('home'); return; }
    entered = true;
    onEnter();
  }

  // 起動: つなぐ → ログイン方法が無ければ連携画面 → 同期 → ゲームへ
  async function start() {
    clearTimeout(retry);
    connecting();
    try {
      info = await withTimeout(fb.account(), CONNECT_TIMEOUT_MS);
    } catch {
      // 通信できない。前にこの端末で連携・同期していれば、端末のセーブで遊べる(つながったら送る)
      if (rec) playOffline(); else offline();
      return;
    }
    if (!info.any) { gate(); return; }
    await afterLogin();
  }
  // 通信できないまま遊んでいた端末が、つながったとき。違うアカウントや、ほかの端末で開かれた後なら開き直す
  async function background() {
    clearTimeout(retry);
    if (live) return;
    try {
      info = await withTimeout(fb.account(), CONNECT_TIMEOUT_MS);
      if (!info.any || info.uid !== rec?.uid) { location.reload(); return; }
      const session = await fb.readSession();
      if (session && session.device !== device) { location.reload(); return; }   // ほかの端末で開かれた: 開き直してサーバーのデータを読む
      await openSync();
    } catch { retry = setTimeout(background, RETRY_MS); }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden && live) syncer.flush().catch(() => {}); });
  window.addEventListener('pagehide', () => { if (live) syncer.flush().catch(() => {}); });

  // 設定の「アカウント」: ログイン方法を足す・パスワードを変える
  function openAccount() {
    const box = el('div', 'ac-modal');
    const handle = openModal({ title: 'アカウント', body: box, actions: [{ label: '閉じる' }] });
    const line = (label, value, ...btns) => { const r = el('div', 'ac-row'); r.append(el('span', null, label), el('b', null, value), ...btns); return r; };
    const m = el('p', 'ac-msg');
    function draw() {
      const rows = [
        line('Google', info.google ? '連携済み' : 'まだ', ...(info.google ? [] : [button('連携する', '', async b => { m.textContent = 'Google の画面を開いています…'; await busy([b], async () => { try { const r = await fb.linkGoogle(); if (r.conflict) { m.textContent = 'この Google は別のデータに付いています(フレンド画面から切り替えられます)'; return; } info = await fb.account(); m.textContent = 'Google と連携しました'; draw(); } catch (e) { m.textContent = authMessage(e); } }); })])),
        line('名前とパスワード', info.password ? `設定済み(名前: ${getSave().profile.name})` : 'まだ',
          info.password ? button('パスワードを変える', '', () => change()) : button('設定する', '', () => { handle.close?.(); passwordFromSettings(); })),
      ];
      box.replaceChildren(...rows, m);
    }
    function change() {
      const pw = input('password', `新しいパスワード(${PASSWORD_MIN}文字以上)`), pw2 = input('password', 'もう一度');
      pw.autocomplete = pw2.autocomplete = 'new-password';
      const ok = button('変える', 'primary', async b => {
        if (pw.value.length < PASSWORD_MIN) { m.textContent = `パスワードは${PASSWORD_MIN}文字以上にしてください`; return; }
        if (pw.value !== pw2.value) { m.textContent = '2つのパスワードが違います'; return; }
        await busy([b], async () => { try { await fb.changePassword(pw.value); m.textContent = 'パスワードを変えました'; draw(); } catch (e) { m.textContent = authMessage(e); } });
      });
      box.replaceChildren(pw, pw2, ok, m);
    }
    draw();
  }
  // 設定から名前+パスワードを足す(連携画面と同じ形。終わったら設定に戻る)
  function passwordFromSettings() {
    const name = input('text', `名前(${PROFILE_NAME_MAX}文字まで)`, getSave().profile.name, PROFILE_NAME_MAX);
    const pw = input('password', `パスワード(${PASSWORD_MIN}文字以上)`), pw2 = input('password', 'パスワード(もう一度)');
    pw.autocomplete = pw2.autocomplete = 'new-password';
    const m = el('p', 'ac-msg', '設定した名前は、あとから変えられません。');
    openModal({ title: '名前とパスワードを設定', body: [name, pw, pw2, m], actions: [
      { label: '設定する', primary: true, onClick: () => {
        const n = name.value.replace(/\s+/g, ' ').trim().slice(0, PROFILE_NAME_MAX);
        if (!cleanLoginName(n)) { m.textContent = '名前を入れてください'; return false; }
        if (pw.value.length < PASSWORD_MIN) { m.textContent = `パスワードは${PASSWORD_MIN}文字以上にしてください`; return false; }
        if (pw.value !== pw2.value) { m.textContent = '2つのパスワードが違います'; return false; }
        m.textContent = '設定しています…';
        fb.linkPassword(n, pw.value).then(a => {
          info = a;
          replaceSave({ ...getSave(), profile: { ...getSave().profile, name: n } });
          onNameChange();
          m.textContent = '設定しました';
        }).catch(e => { m.textContent = authMessage(e); });
        return false;
      } },
      { label: '閉じる' },
    ] });
  }

  return {
    start,
    // setSave のたびに呼ぶ(prev → next)
    changed(prev, next) {
      if (!rec) return;
      if (!rec.dirty) { rec = { ...rec, dirty: true }; writeSync(storage, rec); }
      if (!live) return;
      syncer.changed();
      if (prev && next && spent(prev, next)) syncer.flush().catch(() => {});
    },
    nameLocked: () => info.password,   // 名前+パスワードを設定したら、名前は変えられない
    methods: () => ({ ...info }),
    openAccount,
  };
}
