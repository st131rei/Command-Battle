import { mountBattle } from './battle-screen.js';
import { inviteUrl, normalizeCode } from '../net/protocol.js';
import { loadPeer, iceConfig, hostRoom, joinRoom } from '../net/peer.js';
import { createHost, onGuest, onHostCommands, onHostReady, onTick, hostRemaining, hostPick, hostDrop } from '../net/host.js';
import { mountTeamPick } from './team-pick.js';
import { createGuest, guestHello, onHost, guestCommands, guestDraft, guestReady, guestRemaining } from '../net/guest.js';
import { $ } from './dom.js';
import { NET_DOWN } from '../net/account.js';


const HELLO_WAIT_MS = 15000;   // ゲスト: hello を送ってから対戦が始まるまで待つ長さ
const MISMATCH = '相手とゲームの版が違います。両方ともページを読み込み直してください';
const REASONS = {
  'peer-unavailable': '部屋が見つかりません。コードを確かめてください',
  'unavailable-id': '部屋を作れませんでした。もう一度試してください',
  network: NET_DOWN,
  'server-error': '接続サーバーにつながりません',
  version: MISMATCH,
  team: MISMATCH,
  'tour-team': 'チームを受け付けられませんでした。選び直してください',
  'connect-timeout': 'つながりませんでした。もう一度試してください',
  room: 'この部屋には入れません。大会の部屋とふだんの部屋は別です',
};
// ホスト: 入ってきた相手を断ったときの知らせ(部屋は残して、次の相手を待つ)
const HOST_REFUSED = { 'tour-team': '相手が選び直すのを待っています…', room: '相手を待っています…' };
export const PVP_SPEED = 2;   // フレンド対戦・大会の速さ(2倍速で固定。2027-01-01 ユーザー指示)

// フレンド対戦・大会で startOnline に渡す設定の共通部分。extra で足す・上書きする
export const lobbyOptions = (ctx, team, extra = {}) => ({
  audio: ctx.audio, team,
  getSettings: () => ctx.settings,
  onSettings: ctx.updateSettings,
  ...extra,
});

// 部屋を作る / 入る → 対戦 → 終了・切断 までの流れ。DOM と通信をつなぐだけで、進行の判断は host.js / guest.js
// フレンド対戦(2026-12-14): title で見出しを変え、onCode で部屋コードを受け取り(申し込みに載せる)、
// onCleanup で後片付け(申し込みの削除)、back で戻る画面を変える
// helloExtra: ゲストが最初に送る hello に足すもの(フレンド対戦: 自分の uid)。ホストは受け取った hello を onMatchEnd の3つ目で渡す
// tour: 大会の試合(2027-01-02)。ホストは { used, mid }、ゲストは { code, mid, ids } を createHost / createGuest に渡す。
//   切断の勝ち負けはふだんの対戦と同じ。onMatchEnd の3つ目に dropped: true が付く
// pick: つながった後に2人ともチームを選ぶ(フレンド対戦。2027-01-02)。
//   { chars, initial, check(ids), ownOf(id), build(ids) → 送るチーム }。team は使わない
// onRefused: ゲストがホストに断られたとき、理由('version' / 'team' / 'tour-team' / 'room')を受け取る
export function startOnline(mode, { onBattle, team, manager = null, deep = false, turn, audio, getSettings, onSettings, onMatchStart, onMatchEnd, initialCode = '', title = '', onCode = null, onCleanup = null, back, helloExtra = null, onMatchVoid = null, fixedSpeed = null, tour = null, onRefused = null, pick = null }) {
  let link = null, screen = null, loop = null, draftLoop = null, helloTimer = null;
  // チームを選ぶ画面(pick のときだけ)。picked = 自分が決めた
  let picker = null, picked = false;
  const closePicker = () => {
    picker?.close(); picker = null;
    $('team-pick').hidden = true;
    $('lobby').classList.remove('picking');
  };
  const openPicker = onDecide => {
    if (picker || ended) return;
    $('lobby').classList.add('picking');
    $('team-pick').hidden = false;
    picker = mountTeamPick($('team-pick'), { ...pick, manager, title: pick.title || title || 'チームを選ぶ', audio, onBack: goHome,
      onDecide: (ids, selected) => { picked = true; onDecide(ids, selected); } });
  };
  let ended = false, over = false;
  const stopLoops = () => { clearInterval(loop); clearInterval(draftLoop); };

  const status = t => { $('lobby-status').textContent = t; };
  // 決着の結果を受け取ったら1試合に1回だけ知らせる(石・レベルの増減)。結果画面に出す1行を受け取る
  let resultNote = '';
  let lastState = null, mySide = null;   // 途中切断の勝ち負けに使う
  let guestHello_ = null, lastHello = null;   // ホスト: 対戦が始まったときのゲストの hello(フレンド対戦で相手を確かめる)
  // surrendered: 降参して負けた(ランク経験値なし)
  const matchOver = (state, side, surrendered = false, dropped = false) => {
    if (over) return; over = true;
    resultNote = onMatchEnd?.(state, side, { hello: guestHello_, surrendered, dropped }) || '';
  };
  // 対戦中に画面を裏に回した(アプリの切り替え・画面を消す)。裏にいた間か、戻ってすぐ(8秒以内)の切断は自分の負け
  let wasHidden = false, backAt = 0;
  const onHide = () => {
    if (!screen || over) return;
    if (document.hidden) wasHidden = true;
    else if (wasHidden) { wasHidden = false; backAt = Date.now(); }
  };
  const awayRecently = () => document.hidden || wasHidden || (backAt > 0 && Date.now() - backAt < 8000);
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);
  function cleanup() {
    ended = true;
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onHide);
    stopLoops(); clearTimeout(helloTimer);
    closePicker();
    clearTimeout(surrenderTimer);   // 降参の返事を待つ間に離れても、後から負けを精算しない(次の対戦の印を消さないように)
    try { link?.close(); } catch { /* 無視 */ }
    screen?.destroy(); screen = null;
    $('notice').hidden = true;
    try { onCleanup?.(); } catch { /* 無視 */ }
  }
  function goHome() { if (!ended) back(); }
  function notice(text) {
    if (ended) return;
    $('notice-text').textContent = text;
    $('notice').hidden = false;
    $('notice-home').onclick = goHome;
  }
  function onClose(why) {
    if (ended || over) return;
    stopLoops();   // 切れた後は裏でターンを進めない
    if (screen && lastState) {
      // 途中切断は切断した側の負け。
      //  負け: 自分の回線が切れている・降参を送った後・対戦中に画面を裏に回した(戻ってきたら切れていた)
      //  勝ち: 相手が去った知らせ(bye)が届いた
      //  どちらとも言えない(両方とも画面を開いたまま、つながらなくなった・原因の分からない close/error): 記録しない
      //  (2027-01-03: close/error は通信の経路が切れただけでも両方の端末に届き、両方が勝ちにしていた)
      const lost = navigator.onLine === false || surrendering || awayRecently();
      if (!lost && why !== 'bye') {
        over = true;
        try { onMatchVoid?.(); } catch { /* 無視 */ }
        notice(tour ? '通信が途切れました。この試合は記録しません。もう一度対戦できます' : '通信が途切れました。この対戦は記録しません');
        return;
      }
      const winner = lost ? (mySide === 'A' ? 'B' : 'A') : mySide;
      matchOver({ ...lastState, winner }, mySide, lost && surrendering, true);
      notice(`${lost ? '通信が切れました' : '相手が切断しました'}。${lost ? '負け' : '勝ち'}になります${resultNote ? `(${resultNote})` : ''}`);
      return;
    }
    notice(screen ? '切断されました' : (REASONS[why] || '接続できませんでした'));
  }
  $('lobby-cancel').onclick = goHome;

  // 降参の勝ち負けはホストが決める(行き違いで両方負けにならないように)。
  // ホストの降参: その場で負けにして { surrender, loser: 'A' } を送る。
  // ゲストの降参: { surrender } を送り、ホストの返事(loser: 'B')か決着の結果を待つ。
  //   ホストは決着した後に届いた降参は無視する(ゲストはその前に届く決着の結果で精算する)
  let surrendering = false, surrenderTimer = null;
  function endBySurrender(winner, reason) {
    if (ended || over) return;
    stopLoops(); clearTimeout(surrenderTimer);
    matchOver({ ...lastState, winner }, mySide, winner !== mySide);
    screen?.endMatch(winner, reason);
  }
  const other = side => (side === 'A' ? 'B' : 'A');
  const surrender = () => {
    if (over || surrendering) return;
    if (mySide === 'A') {
      try { link?.send({ t: 'surrender', loser: 'A' }); } catch { /* 届かなくても相手は切断として勝ちになる */ }
      endBySurrender('B', '降参しました');
      return;
    }
    surrendering = true;
    try { link?.send({ t: 'surrender' }); } catch { /* 返事が来なければ下の待ち時間で負けにする */ }
    // ホストから返事が来ないまま時間が過ぎたら、こちらで負けにする
    surrenderTimer = setTimeout(() => endBySurrender('A', '降参しました'), 8000);
  };
  const onSurrendered = msg => {
    if (msg?.t !== 'surrender') return false;
    if (!screen || over) return true;
    if (mySide === 'A') {
      // ゲストの降参: まだ決着していなければホストの勝ち。返事を送る
      try { link?.send({ t: 'surrender', loser: 'B' }); } catch { /* 無視 */ }
      endBySurrender('A', '相手が降参しました');
    } else {
      const loser = msg.loser === 'B' ? 'B' : 'A';
      endBySurrender(other(loser), loser === 'B' ? '降参しました' : '相手が降参しました');
    }
    return true;
  };

  function mount(state, side, onSubmit) {
    closePicker();
    lastState = state; mySide = side;
    onMatchStart?.();
    onBattle();
    audio.playBgm('bgm-battle');
    screen = mountBattle($('battle'), {
      state, mySide: side, onSubmit, audio, settings: getSettings(), onSettings: s => onSettings({ ...s, speed: getSettings().speed }),   // 2倍速は使えない。ふだんの速さの設定は残す
      canSpeed: false, fixedSpeed,
      onLeave: goHome,
      resultNote: () => resultNote,
      onSurrender: surrender,
      canSkip: false,   // オンライン対戦は再生を飛ばさない(相手と見ている場面がずれないように)
    });
  }

  // ---- 画面の準備 ----
  $('lobby-title').textContent = title || (mode === 'host' ? '部屋を作る' : 'コードで入る');
  $('lobby-host').hidden = mode !== 'host';
  $('lobby-join').hidden = mode !== 'join';
  $('lobby-link').hidden = true;
  $('lobby-code').textContent = '----';
  $('lobby-copy').onclick = null;   // 前の部屋のリンクをコピーしないように
  status(mode === 'host' ? '部屋を準備しています…' : '');

  if (mode === 'host') {
    let match = createHost(pick ? null : team, Math.random, { deep, tour, manager });
    const apply = r => {
      match = r.match;
      for (const m of r.out) link.send(m);
      // 版違い・編成エラー: その相手だけ切って、部屋は残す(読み込み直した相手が入り直せるように)
      const refused = r.out.find(m => m.t === 'error');
      if (refused && !screen) { status(HOST_REFUSED[refused.reason] || REASONS[refused.reason] || MISMATCH); link.reject?.(); }
      const start = r.out.find(m => m.t === 'start');
      if (start && !screen) {
        guestHello_ = lastHello;   // 受け付けた hello(はじかれた hello は使わない)
        link.started?.();
        mount(start.state, 'A', cmds => apply(onHostCommands(match, cmds, Date.now())));
        loop = setInterval(() => {
          if (!screen) return;
          apply(onTick(match, Date.now(), screen.currentCommands()));
          screen?.setRemaining(hostRemaining(match, Date.now()));
        }, 250);
      }
      if (r.result) {
        lastState = r.result.state;
        if (r.result.state.winner) matchOver(r.result.state, 'A');
        const turn = match.session.turn;   // この再生のターン(完了が遅れて届いても、次のターンの ready にしない)
        screen.showTurn(r.result, () => apply(onHostReady(match, Date.now(), turn)));
      }
    };
    Promise.all([iceConfig(turn()), loadPeer()]).then(([ice]) => {
      if (ended) return;
      link = hostRoom({
        ice,
        onCode: code => {
          $('lobby-code').textContent = code;
          const url = inviteUrl(location.href, { room: code, ...turn() });
          $('lobby-copy').onclick = async () => {
            try { await navigator.clipboard.writeText(url); status('招待リンクをコピーしました'); }
            catch { const i = $('lobby-link'); i.hidden = false; i.value = url; i.select(); status('このリンクをコピーして相手に送ってください'); }
          };
          status(onCode ? '相手の返事を待っています…' : '相手を待っています…');
          onCode?.(code);
        },
        onOpen: () => {
          if (ended) return;
          status('準備中…');
          if (pick && !picked) openPicker((ids, manager) => apply(hostPick({ ...match, manager }, pick.build(ids), Date.now())));
        },
        // 始まる前に相手が抜けた: 届いていたチームを捨てて、入り直すのを待つ
        // 選ぶ画面は開いたまま(選んでいたキャラも、決めたチームも残す。入り直したら hello からやり直す)
        onDrop: () => { if (!ended && !screen) match = hostDrop(match); },
        onData: msg => { if (msg?.t === 'hello' && !screen) lastHello = msg; if (!ended && !onSurrendered(msg)) apply(onGuest(match, msg, Date.now())); },
        onClose,
      });
    }).catch(() => { if (!ended) status('接続できませんでした'); });
  } else {
    let view = createGuest(pick ? null : team, { deep, tour, manager });
    $('join-code').value = initialCode;
    const go = () => {
      const code = normalizeCode($('join-code').value);
      if (!code) { status('部屋コードは4文字です'); return; }
      let refused = null;   // ホストに断られた理由(切れたときの知らせに使う)
      const refuse = reason => { refused = reason; try { onRefused?.(reason); } catch { /* 無視 */ } notice(REASONS[reason] || '接続できませんでした'); link?.close(); };
      $('join-go').disabled = true;
      status('接続しています…');
      Promise.all([iceConfig(turn()), loadPeer()]).then(([ice]) => {
        if (ended) return;
        link = joinRoom(code, {
          ice,
          onOpen: () => {
            if (ended) return;
            status('接続しました。準備中…');
            const hello = () => {
              link.send({ ...guestHello(view), ...(helloExtra || {}) });
              // 古い版のホストは新しい hello を読めず、何も返さないことがある。待ち続けずに版違いとして閉じる
              clearTimeout(helloTimer);
              helloTimer = setTimeout(() => { if (!ended && !screen) refuse('version'); }, HELLO_WAIT_MS);
            };
            // 選んでから hello を送る(ホストがまだ選んでいれば wait が返る)
            if (pick) openPicker((ids, manager) => { view = { ...view, manager, team: pick.build(ids) }; hello(); });
            else hello();
          },
          onData: msg => {
            if (ended || onSurrendered(msg)) return;   // やめた直後に届いたものは使わない
            const r = onHost(view, msg, Date.now());
            view = r.view;
            if (!r.show) return;
            if (r.show.type === 'start' && !screen) {
              clearTimeout(helloTimer);
              mount(r.show.state, 'B', cmds => link.send(guestCommands(view, cmds)));
              loop = setInterval(() => screen?.setRemaining(guestRemaining(view, Date.now())), 250);
              draftLoop = setInterval(() => {
                if (!screen) return;
                const d = guestDraft(view, screen.currentCommands());
                view = d.view;
                if (d.out) link.send(d.out);
              }, 1000);
            } else if (r.show.type === 'result' && screen) {
              lastState = r.show.result.state;
              if (r.show.result.state.winner) matchOver(r.show.result.state, 'B');
              const played = view;   // この再生のターン番号で ready を送る(次の結果が届いた後に古い再生が終わっても、次のターンの分にしない)
              screen.showTurn(r.show.result, () => link.send(guestReady(played)));
            } else if (r.show.type === 'wait') {
              clearTimeout(helloTimer);   // ホストが選び終わるのを待つ(版違いではない)
            } else if (r.show.type === 'error' && !screen) {
              refuse(r.show.reason);   // つないだままだと、ホストの部屋が埋まったままになる
            }
          },
          onClose: why => {
            clearTimeout(helloTimer);
            if (ended) return;   // 前のロビーの接続が後から閉じても、今の画面のボタンを触らない
            closePicker(); picked = false;
            $('join-go').disabled = false;
            onClose(refused || why);
          },
        });
      }).catch(() => {
        if (ended) return;
        $('join-go').disabled = false;
        status('接続できませんでした');
      });
    };
    $('join-go').disabled = false;
    $('join-go').onclick = go;
    if (initialCode) go();
  }
  return { close: cleanup, cancel: goHome, status: t => { if (!ended) status(t); } };
}
