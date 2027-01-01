import * as fb from '../net/firebase.js';
import { PASSWORD_MIN, authMessage, cleanLoginName } from '../net/account.js';
import { decide, cloudDoc, createSyncer, deviceId, loadSync, writeSync } from '../game/sync.js';
import { PROFILE_NAME_MAX, rankOf } from '../game/profile.js';
import { SAVE_VERSION, newerSaved } from '../game/save.js';
import { openModal, toast } from './modal.js';
import { $, el, amountEl } from './dom.js';

// セーブのクラウド化とアカウント連携(2026-12-16。設計: docs/superpowers/specs/2026-12-16-cloud-save-design.md)
// - 起動したら Firebase につなぎ、ログイン方法(Google / 名前+パスワード)が無ければ、閉じられない連携画面を出す
// - 連携が済んだら、クラウドと端末のどちらのセーブを使うか決め(game/sync.js の decide)、この端末を「今遊んでいる端末」にする
// - 遊んでいる間は、変更を 5 秒まとめて送る。ほかの端末で開かれたら「別の端末で開かれています」で止める
// - 前に連携した端末は、通信できなくても端末のセーブで遊べる(つながったら送る)
const CONNECT_TIMEOUT_MS = 12000;
const LINK_CONFIRM = 'この Google は、別のデータに付いています。切り替えると、この端末のデータではなく、そのデータで遊びます。切り替えますか？';
const SETTINGS_CONFIRM = 'この Google は、別のデータに付いています。切り替えると、そのデータで遊びます(今のデータは、このアカウントにログインすれば戻せます)。';
const RETRY_MS = 30000;
const { withTimeout } = fb;
// 失うと痛い操作(ガチャ・覚醒・深層解放など、石・雫・聖晶・覚醒石を使ったとき)は、待たずにすぐ送る
const spent = (a, b) => b.stones < a.stones || b.drops !== a.drops || b.shards < a.shards || JSON.stringify(a.awakenStones) !== JSON.stringify(b.awakenStones);

export function createCloud({ storage, getSave, replaceSave, hasLocalSave, show, audio, onEnter, onAdopt = () => {}, onNameChange = () => {}, onBlock = () => {} }) {
  const device = deviceId(storage);
  let info = { uid: '', google: false, password: false, any: false };
  let live = false;       // クラウドと同期している(この端末が今遊んでいる端末)
  let entered = false;    // ゲームに入った(ホームを出した)
  let unwatch = null, retry = null, pendingWrite = null;
  let paused = false;     // stop で同期を止めた(切り替えに失敗したら resumeIfSame で戻す)
  let bgRun = null;       // 走っている background(timer と online が重なっても1つだけ走らせる)
  let rec = loadSync(storage);

  const syncer = createSyncer({
    send: async () => {
      // 同期を始めたアカウントのままか(Google の切り替えの途中で、前のアカウントのセーブを切り替えた先に書かないように。レビュー)
      if ((await fb.currentUid()) !== rec?.uid) { syncer.stop(); live = false; return; }
      // 前の書き込みが、まだ Firebase の中で送られるのを待っている(圏外): 新しく積まない(レビュー2)。届いたら続きを送る
      if (pendingWrite) throw Object.assign(new Error('pending'), { code: 'pending' });
      // 新しい版のページで保存された(このページは古い): 知らない項目を落とした形でクラウドを上書きしない
      if (getSave().v > SAVE_VERSION || newerSaved(storage)) { syncer.stop(); return; }
      const doc = cloudDoc(getSave(), device, Date.now());
      const w = fb.writeCloudSave(doc);
      pendingWrite = w;
      // 届いたら(圏外から戻った)、待たずに続きを送る(レビュー3)
      w.catch(() => {}).finally(() => { if (pendingWrite === w) { pendingWrite = null; if (live) syncer.kick(); } });
      try { await withTimeout(w, CONNECT_TIMEOUT_MS); } catch (e) {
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
  const busy = async (btns, fn) => {
    for (const b of btns) {
      b.disabled = true;
      b.setAttribute('aria-busy', 'true');
    }
    try { await fn(); } finally {
      for (const b of btns) {
        b.disabled = false;
        b.removeAttribute('aria-busy');
      }
    }
  };
  const input = (type, placeholder, value = '', max = 64) => { const i = el('input', 'ac-in'); i.type = type; i.placeholder = placeholder; i.value = value; i.maxLength = max; i.autocomplete = type === 'password' ? 'current-password' : 'username'; i.autocapitalize = 'off'; i.spellcheck = false; return i; };

  function connecting(text = 'サーバーにつないでいます…') { screen('Ursula Stars', el('p', 'ac-lead', text)); }
  function offline() {
    screen('通信できません', el('p', 'ac-lead', '電波を確かめてください。つながったら自動で進みます。'), button('もう一度ためす', 'primary', () => start()));
    clearTimeout(retry); retry = setTimeout(() => start(), RETRY_MS);
  }
  // 連携画面(閉じられない)。端末のセーブがあるか(今遊んでいる人か)で中身を変える
  function gate(mode = hasLocalSave() ? 'link' : 'login') {
    if (mode === 'link') {
      screen('アカウントの連携',
        el('p', 'ac-lead', 'セーブをサーバーに預けます。機種変更しても、ログインすれば同じデータで遊べます。'),
        el('p', 'ac-lead', 'どちらかを設定すると、ゲームに進めます。'),
        button('Google と連携する', 'primary', b => linkGoogle([b])),
        button('名前とパスワードを設定する', '', () => passwordForm('link')),
        // ほかの端末で名前とパスワードを設定した人は、ここからそのアカウントに入る(レビュー)
        button('ほかの端末で設定した名前とパスワードでログイン', '', () => passwordForm('login', 'link')),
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
  function passwordForm(kind, from = kind === 'link' ? 'link' : 'login') {
    const name = input('text', `名前(${PROFILE_NAME_MAX}文字まで)`, kind === 'link' ? getSave().profile.name : '', PROFILE_NAME_MAX);
    const pw = input('password', `パスワード(${PASSWORD_MIN}文字以上)`);
    const pw2 = input('password', 'パスワード(もう一度)');
    if (kind === 'link') pw.autocomplete = pw2.autocomplete = 'new-password';
    const go = button(kind === 'link' ? '設定する' : 'ログイン', 'primary', b => submit([b]));
    const back = button('もどる', 'back', () => gate(from));
    screen(kind === 'link' ? '名前とパスワードを設定' : '名前とパスワードでログイン',
      ...(kind === 'link' ? [el('p', 'ac-lead', '設定した名前は、あとから変えられません。パスワードは忘れないように控えてください。')] : []),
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
        const r = await fb.linkGoogle('link');
        if (r.conflict) {
          // その Google は別のアカウント(前の端末)で使われている: 切り替えると、そのアカウントのデータで遊ぶ
          openModal({ title: 'Google で前に遊んでいました', body: el('p', null, LINK_CONFIRM), actions: [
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
    onBlock();   // これ以降、ほかの画面に切り替わらないようにする(裏の処理が show を呼んでも。レビュー)
    screen('別の端末で開かれています',
      el('p', 'ac-lead', 'このアカウントは、ほかの端末(かブラウザ)で開かれています。遊べるのは、最後に開いた1台だけです。'),
      button('この端末で続ける', 'primary', () => location.reload()));   // 開き直して、最初から同期をやり直す(対戦の途中なら「途中で閉じた」扱い)
  }
  function newer() {
    screen('新しい版のデータがあります', el('p', 'ac-lead', 'ページを読み込み直してください。'), button('読み込み直す', 'primary', () => location.reload()));
  }

  // ---- 同期 ----
  // 「今遊んでいる端末」を見張る。ほかの端末で開かれたら止める
  const watchMine = () => fb.watchSession(s => { if (live && s && s.device !== device) block(); });
  async function afterLogin(preview = false) {
    if (!info.any) { gate(); return; }
    if (!preview) connecting('データを読み込んでいます…');
    let ok;
    try { ok = await openSync(); } catch (e) {
      // サーバーのデータを読めなかった。前にこの端末でこのアカウントと同期していれば、端末のセーブで遊ぶ(つながったら送る)
      // ただし claim が時間切れのときは、届いたか分からないので遊ばせない(後から届いて、ほかの端末を追い出さないように。レビュー2)
      if (!e?.claim && rec && rec.uid === info.uid) { playOffline(); return; }
      screen('つながりませんでした', el('p', 'ac-lead', 'サーバーのデータを読めませんでした。電波を確かめてください。'), button('もう一度ためす', 'primary', b => busy([b], () => afterLogin())));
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
  // 開いたとき(レビュー3でトランザクションに):
  // 1. session とクラウドを読む(失敗するのは圏外なので、前に同期した端末なら端末のセーブで遊べる)
  // 2. 新しい版のデータなら、ここで止まる(claim しない)。選んでもらう場面も、選ぶまで claim しない
  // 3. クラウドを採用するつもりなら、claim の前に、同じアカウントの「送っていない変更あり」の印を消す
  //    (claim の後で止まっても、次に開いたとき古い分を送らない。アカウントの記録は採用が済むまで変えない)
  // 4. トランザクションで、もう一度読んで決め直し、この端末を今遊んでいる端末にする(送るなら同時に送る)
  //    間にほかの端末が書いても取りこぼさない。圏外では積まれずに失敗する
  // 5. 採用なら置き換え、記録を書く
  async function openSync() {
    const T = p => withTimeout(p, CONNECT_TIMEOUT_MS);
    const [session0, cloud0] = await T(Promise.all([fb.readSession(), fb.readCloudSave()]));
    const local = getSave();
    const d0 = decide({ local, cloud: cloud0, sync: loadSync(storage), session: session0, device, uid: info.uid });
    if (d0.action === 'newer') { newer(); return false; }
    const chosen = d0.action === 'choose' ? (await choose(d0)).action : null;   // 'adopt' | 'upload'
    if ((chosen ?? d0.action) === 'adopt' && rec?.uid === info.uid && rec.dirty) { rec = { ...rec, dirty: false }; writeSync(storage, rec); }
    let r;
    try {
      r = await T(fb.claimTx(device, (session, cloud) => {
        let x = decide({ local, cloud, sync: loadSync(storage), session, device, uid: info.uid });
        if (x.action === 'newer') return { claim: false, action: 'newer' };
        // 選んでもらう場面: 選んだ答えがあればそれで。最初に読んだときは無かった(間にほかの端末が送った)なら、選んでもらうためにやり直す(レビュー4)
        if (x.action === 'choose') {
          if (!chosen) return { claim: false, action: 'retry' };
          x = chosen === 'upload' ? { action: 'upload' } : { action: 'adopt', save: x.cloud };
        }
        if (x.action === 'upload') return { claim: true, action: 'upload', upload: cloudDoc(local, device, Date.now()) };
        return { claim: true, action: 'adopt', save: x.save };
      }));
    } catch (e) {
      // こちらの時間切れのときだけ、claim が届いたか分からない(端末だけで遊ばせない)。
      // ほかの失敗(圏外・混み合い・断られた)は、トランザクションなので何も書かれていない(レビュー4)
      if (e?.code === 'network-timeout') { const err = new Error('claim'); err.code = e.code; err.claim = true; throw err; }
      throw e;
    }
    if (r.action === 'newer') { newer(); return false; }
    if (r.action === 'retry') return openSync();
    if (r.action === 'adopt') {
      // 置き換える前の端末のセーブを控えておく(念のため。運営が救える)
      try { storage?.setItem('cb-save2-replaced', JSON.stringify(getSave())); } catch { /* 無視 */ }
      replaceSave(r.save);
    }
    // 送った後に変わった分(選ぶ画面やトランザクションの間に遊んだ分)は、送っていない変更として残し、いつもどおり送る(レビュー4)
    const changedSince = r.action === 'upload' && getSave() !== local;
    rec = { uid: info.uid, at: Date.now(), dirty: changedSince };
    writeSync(storage, rec);
    live = true;
    syncer.resume();
    if (changedSince) syncer.changed();
    if (entered && r.action === 'adopt') onAdopt();
    // 見張りを待つ間に別の見張りが入っても、残すのは1つだけ(上書きされて止められない見張りを残さない)
    unwatch?.(); unwatch = null;
    const w = await T(watchMine());
    unwatch?.();
    unwatch = w;
    return true;
  }
  // 一度もこのアカウントと同期していない端末に育成があり、サーバーにもデータがある: どちらで遊ぶか選んでもらう(黙って消さない。レビュー)
  function choose(d) {
    const sum = s => `ランク ${rankOf(s.playerExp).rank}・キャラ ${Object.keys(s.roster).length}体・星片 ${s.stones}・飴 ${s.candy}`;
    return new Promise(res => {
      screen('どちらのデータで遊びますか',
        el('p', 'ac-lead', 'このアカウントのデータがサーバーにあります。この端末にも別のデータがあります。片方だけを使います(もう片方は使えなくなります)。'),
        amountEl('p', 'ac-lead', `サーバー: ${sum(d.cloud)}`),
        amountEl('p', 'ac-lead', `この端末: ${sum(d.save)}`),
        button('サーバーのデータで遊ぶ', 'primary', () => { connecting('データを読み込んでいます…'); res({ action: 'adopt', save: d.cloud }); }),
        button('この端末のデータで遊ぶ(サーバーを上書き)', '', () => {
          openModal({ title: 'サーバーのデータを上書きします', body: el('p', null, 'サーバーにあったデータは使えなくなります(元に戻せません)。この端末のデータで遊びますか？'), actions: [
            { label: '上書きする', danger: true, onClick: () => { connecting('データを送っています…'); res({ action: 'upload', save: d.save }); } },
            { label: 'やめる' },
          ] });
        }));
    });
  }
  function enter() {
    clearTimeout(retry);
    if (entered) { show('home'); return; }
    entered = true;
    onEnter();
  }

  function confirmSwitch({ intent, code }) {
    const text = intent === 'friends' ? fb.friendSwitchMessage(code)
      : intent === 'settings' ? SETTINGS_CONFIRM : LINK_CONFIRM;
    return new Promise(resolve => openModal({
      title: 'Google で前に遊んでいました', body: el('p', null, text),
      actions: [
        { label: '切り替える', primary: true, onClick: () => resolve(true) },
        { label: 'やめる', onClick: () => resolve(false) },
      ],
      onClose: () => resolve(false),
    }));
  }

  // 起動: つなぐ → ログイン方法が無ければ連携画面 → 同期 → ゲームへ
  async function start(preview = false) {
    clearTimeout(retry);
    if (!preview) connecting();
    try {
      info = await withTimeout(fb.account(), CONNECT_TIMEOUT_MS);
    } catch {
      // 通信できない。前にこの端末で連携・同期していれば、端末のセーブで遊べる(つながったら送る)
      if (rec) playOffline(); else offline();
      return;
    }
    const result = fb.takeGoogleRedirect();
    if (result) {
      const { intent, conflict, error } = result;
      const inGame = intent === 'settings' || intent === 'friends';
      try {
        if (error) throw error;
        if (conflict) {
          if (intent === 'login' || await confirmSwitch(result)) {
            await fb.switchTo(conflict);
            if (inGame) { location.reload(); return; }
            info = await fb.account();
          }
        } else if (inGame) toast('Google と連携しました');
      } catch (e) {
        if (!info.any) { gate(inGame ? undefined : intent); say(authMessage(e)); return; }
        toast(authMessage(e));
      }
    }
    if (!info.any) { gate(result?.intent === 'link' ? 'link' : undefined); return; }
    await afterLogin(preview);
  }
  // 通信できないまま遊んでいた端末が、つながったとき。違うアカウントや、ほかの端末で開かれた後なら開き直す
  // 30秒の timer と online のイベントが重なっても、走っている間は同じものを返す(claim と見張りを二重にしない)
  function background() {
    bgRun ??= runBackground().finally(() => { bgRun = null; });
    return bgRun;
  }
  async function runBackground() {
    clearTimeout(retry);
    if (live) return;
    try {
      info = await withTimeout(fb.account(), CONNECT_TIMEOUT_MS);
      if (!info.any || info.uid !== rec?.uid) { location.reload(); return; }
      const session = await fb.readSession();
      if (session && session.device !== device) { location.reload(); return; }   // ほかの端末で開かれた: 開き直してサーバーのデータを読む
      await openSync();
    } catch (e) {
      // claim が届いたか分からない: 端末だけで遊び続けると、後から届いた claim でほかの端末を追い出すことがあるので止める(レビュー3)
      if (e?.claim) { onBlock(); screen('つながりませんでした', el('p', 'ac-lead', 'サーバーとのやりとりが途中で切れました。読み込み直してください。'), button('読み込み直す', 'primary', () => location.reload())); return; }
      retry = setTimeout(background, RETRY_MS);
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden && live) syncer.flush().catch(() => {}); });
  window.addEventListener('pagehide', () => { if (live) syncer.flush().catch(() => {}); });
  window.addEventListener('online', () => { if (live) syncer.kick(); });   // 電波が戻ったら、送れなかった分をすぐ送る

  // 設定の「アカウント」: ログイン方法を足す・パスワードを変える・別のアカウントに入る
  function openAccount() {
    const box = el('div', 'ac-modal');
    openModal({ title: 'アカウント', body: box, actions: [{ label: '閉じる' }] });
    const line = (label, value, ...btns) => { const r = el('div', 'ac-row'); r.append(el('span', null, label), el('b', null, value), ...btns); return r; };
    const m = el('p', 'ac-msg');
    const small = (text, fn) => button(text, '', fn);
    function draw() {
      box.replaceChildren(
        line('Google', info.google ? '連携済み' : 'まだ', ...(info.google ? [] : [small('連携する', b => google([b]))])),
        line('名前とパスワード', info.password ? `設定済み(名前: ${getSave().profile.name})` : 'まだ',
          info.password ? small('パスワードを変える', () => change()) : small('設定する', () => form('link'))),
        small('別のアカウントにログイン', () => form('login')),
        m);
    }
    async function google(btns) {
      m.textContent = 'Google の画面を開いています…';
      await busy(btns, async () => {
        try {
          const r = await fb.linkGoogle('settings');
          if (r.conflict) {
            // その Google は別のアカウントに付いている: 切り替えるなら、そのアカウントのデータで遊ぶ(開き直す)
            box.replaceChildren(el('p', null, SETTINGS_CONFIRM),
              small('やめる', () => { m.textContent = ''; draw(); }),   // いいえを左、はいを右(2026-12-20)
              small('切り替える', async b => { await busy([b], async () => { try { await stop(); await fb.switchTo(r.conflict); location.reload(); } catch (e) { m.textContent = authMessage(e); resumeIfSame(); } }); }), m);
            return;
          }
          info = await fb.account(); m.textContent = 'Google と連携しました'; draw();
        } catch (e) { m.textContent = authMessage(e); }
      });
    }
    // 名前+パスワード。link: このアカウントに設定する / login: 別のアカウントに入る(開き直す)
    function form(kind) {
      const name = input('text', `名前(${PROFILE_NAME_MAX}文字まで)`, kind === 'link' ? getSave().profile.name : '', PROFILE_NAME_MAX);
      const pw = input('password', `パスワード(${PASSWORD_MIN}文字以上)`), pw2 = input('password', 'パスワード(もう一度)');
      if (kind === 'link') pw.autocomplete = pw2.autocomplete = 'new-password';
      m.textContent = kind === 'link' ? '設定した名前は、あとから変えられません。' : 'ログインすると、そのアカウントのデータで遊びます(今のデータは、今のアカウントにログインすれば戻せます)。';
      const go = small(kind === 'link' ? '設定する' : 'ログイン', async b => {
        const n = name.value.replace(/\s+/g, ' ').trim().slice(0, PROFILE_NAME_MAX);
        if (!cleanLoginName(n)) { m.textContent = '名前を入れてください'; return; }
        if (pw.value.length < PASSWORD_MIN) { m.textContent = `パスワードは${PASSWORD_MIN}文字以上にしてください`; return; }
        if (kind === 'link' && pw.value !== pw2.value) { m.textContent = '2つのパスワードが違います'; return; }
        await busy([b], async () => {
          try {
            if (kind === 'link') {
              info = await fb.linkPassword(n, pw.value);
              const saved = replaceSave({ ...getSave(), profile: { ...getSave().profile, name: n } });
              cloudChanged();
              onNameChange();
              if (saved.ok) m.textContent = '設定しました';
              draw();
            } else {
              await stop();   // 今のアカウントの分を送ってから止める(ログインした先に送らないように)
              await fb.signInPassword(n, pw.value);
              location.reload();   // 開き直して、そのアカウントのデータを読む
            }
          } catch (e) { m.textContent = authMessage(e); if (kind === 'login') resumeIfSame(); }
        });
      });
      box.replaceChildren(name, pw, ...(kind === 'link' ? [pw2] : []), go, small('もどる', () => { m.textContent = ''; draw(); }), m);
    }
    // パスワードを変える: 今のパスワードで確かめてから(Firebase は直近のログインを求めるため。レビュー)
    function change() {
      const cur = input('password', '今のパスワード');
      const pw = input('password', `新しいパスワード(${PASSWORD_MIN}文字以上)`), pw2 = input('password', 'もう一度');
      pw.autocomplete = pw2.autocomplete = 'new-password';
      const ok = small('変える', async b => {
        if (pw.value.length < PASSWORD_MIN) { m.textContent = `パスワードは${PASSWORD_MIN}文字以上にしてください`; return; }
        if (pw.value !== pw2.value) { m.textContent = '2つのパスワードが違います'; return; }
        await busy([b], async () => {
          try { await fb.changePassword(cur.value, pw.value); m.textContent = 'パスワードを変えました'; draw(); } catch (e) { m.textContent = authMessage(e); }
        });
      });
      m.textContent = '';
      box.replaceChildren(cur, pw, pw2, ok, small('もどる', () => { m.textContent = ''; draw(); }), m);
    }
    draw();
  }
  // 同期を止める(別のアカウントに切り替える前)。失敗して同じアカウントのままなら戻す
  // 前のアカウントのまま、送っていない分を先に送る(レビュー2)
  async function stop() {
    const unsynced = () => { const e = new Error('unsynced'); e.code = 'unsynced'; return e; };
    // 圏外で遊んだ分(live でないのに送っていない変更がある)も、送れるまで切り替えない。すぐ送りにいく(2027-01-02 レビュー)
    if (!live && rec?.dirty) { background(); throw unsynced(); }
    // 送れなかったら切り替えない(切り替えた先のデータで、送っていない分の端末のセーブが置き換わるため。2026-12-18 レビュー)
    if (live) {
      try { await withTimeout(syncer.settle(), CONNECT_TIMEOUT_MS); } catch { throw unsynced(); }
      // 待っている間に変わった分があれば、止めずに断る(止める直前にもう一度確かめる)
      if (syncer.dirty() || syncer.busy()) throw unsynced();
    }
    paused = live;
    live = false; syncer.stop(); unwatch?.(); unwatch = null;
  }
  async function resumeIfSame() {
    // 切り替えに失敗して同じアカウントのまま: 同期を戻す(黙って止まったままにしない。レビュー2)
    // stop で止めたときだけ戻す(圏外で遊んでいた端末を、この端末を今遊んでいる端末にしないまま live にしない)
    try {
      if (!paused || (await fb.currentUid()) !== rec?.uid || live) return;
      paused = false;
      live = true; syncer.resume();
      const w = await watchMine();
      unwatch?.(); unwatch = w;
      if (syncer.dirty()) syncer.flush().catch(() => {});
    } catch { /* 次に開いたとき */ }
  }
  // 名前を変えた(replaceSave は送らないので、ここで送る)
  function cloudChanged() { if (rec) { rec = { ...rec, dirty: true }; writeSync(storage, rec); } if (live) syncer.changed(); }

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
    stop,   // 別のアカウントに切り替える前に(フレンド画面の Google の切り替え)。送っていない分を送ってから止める
    resumeIfSame,   // 切り替えに失敗したとき
    methods: () => ({ ...info }),
    openAccount,
  };
}
