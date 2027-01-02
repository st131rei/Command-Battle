import { createBattle } from '../battle/state.js';
import { CHARACTERS } from '../data/characters.js';
import { createSession, submit, tick, remainingMs, restartTimer } from '../battle/session.js';
import { showRaidGuide } from './event-screen.js';
import { mountBattle } from './battle-screen.js';
import { parseInvite } from '../net/protocol.js';
import { buildTowerTeam, finishTowerMatch, towerProblem } from '../game/tower.js';
import { settleBattle, startMatch, settlePending, clearMatch, matchLive } from '../game/outcome.js';
import { cpuCommands } from '../battle/ai.js';
import { buildCpuTeam } from '../game/cpu.js';
import { practiceLevel, practiceStoneMult, unlocksHard } from '../game/practice.js';
import { powerOfStats } from '../game/power.js';
import { recordBattle, resultOf, rankText } from '../game/profile.js';
import { addResult, sendInvite, watchInvite, dropInvite } from '../net/firebase.js';
import { pairId, winnerUid, INVITE_MS } from '../game/friends.js';
import { aliveUnits } from '../battle/state.js';
import { settleRaidBattle, eventState, evSave, bossFighter, bossHpLeft } from '../game/event.js';
import { BALANCE } from '../data/balance.js';
import { raidOptions, raidBoss, raidFoes, settleSharedRaid } from '../game/raid.js';
import { makeRng } from '../battle/rng.js';
import { toast, openModal } from './modal.js';
import { recordKill, challengeRaid } from './raid-net.js';
import { managerOf, ownedTeachers } from '../game/managers.js';
import { activeSlot, activeTeam, fightersOf, onlineFightersOf, randomTeam, teamError } from '../game/teams.js';
import { $ } from './dom.js';
import { readJson, writeJson } from '../game/prefs.js';
import { lobbyOptions, PVP_SPEED } from './lobby.js';

export function createMatch(ctx) {
  const { getSave, setSave, storage, audio, updateSettings, nav, canEdit, myFighters } = ctx;
  const myManager = save => managerOf(save, activeSlot(save));
  const myManagers = () => ({ A: myManager(getSave()) });
  const renderHomeTeam = message => ctx.renderHomeTeam(message);
  const fighter = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });

  // ---- 対戦中の印(2026-12-14) ----
  // タブを2つ開いても、1回の対戦が「途中で閉じた負け」と「勝ち」の両方で記録されないようにする。
  // 対戦中のタブは cb-live に { id, at } を書き続ける(バトル画面を離れたら止まる)。新しい印がある間は、
  // ほかのタブは前回の対戦を負けにせず、新しい対戦も始めない
  const LIVE_KEY = 'cb-live';
  let liveId = '', liveTimer = null;
  const readLive = () => readJson(storage, LIVE_KEY, null);
  const otherTabLive = () => matchLive(getSave(), readLive(), Date.now()) && getSave().pendingMatch.id !== liveId;
  function beat() {
    if (!liveId || $('battle').hidden) { clearInterval(liveTimer); liveTimer = null; return; }
    writeJson(storage, LIVE_KEY, { id: liveId, at: Date.now() });
  }
  // 前回の対戦が途中で終わっていたら負けにする(ほかのタブで対戦中なら、そのまま)
  const settleStale = s => (otherTabLive() ? { save: s, note: '' } : settlePending(s));
  function beginMatch(ids, mode) {
    liveId = Math.random().toString(36).slice(2, 10);
    setSave(startMatch(settleStale(getSave()).save, ids, mode, liveId));
    clearInterval(liveTimer);
    liveTimer = setInterval(beat, 4000);
    setTimeout(beat, 0);
  }
  // この対戦の印がもう無い(ほかのタブが片付けた)なら、二重に記録しない
  const mineStillPending = () => !liveId || getSave().pendingMatch?.id === liveId;
  // ほかのタブで対戦中なら始めない(ホームに戻して知らせる)
  function busyElsewhere() {
    if (!otherTabLive()) return false;
    nav.tab('home');
    renderHomeTeam('別のタブで対戦中です。そちらを終えてから始めてください');
    return true;
  }

  function settle(ids, state, mySide, stoneMult = 1, mode = 'cpu', surrendered = false) {
    if (!mineStillPending()) { liveId = ''; return 'ほかのタブで記録済みのため、この対戦は記録しません'; }
    liveId = '';
    const r = settleBattle(getSave(), { ids, winner: state.winner, mySide, alive: aliveUnits(state, mySide).length, stoneMult, mode, surrendered });
    if (!setSave(r.save).ok) return '';
    return r.text;
  }
  // フレンド戦: 石は変わらず、勝敗とランク経験値だけ
  function settleFriend(state, mySide, surrendered = false) {
    const k = recordBattle(getSave(), 'friendRt', resultOf(state.winner, mySide), { surrendered });
    if (!setSave(k.save).ok) return '';
    return rankText(k);
  }

  function startTower(n) {
    if (!canEdit()) return;
    if (busyElsewhere()) return;
    const ids = activeTeam(getSave());
    if (towerProblem(getSave(), n, ids)) return nav.current().id === 'battle' ? nav.back() : nav.replace('tower');
    const state = createBattle(fightersOf(getSave(), ids), buildTowerTeam(n), { managers: myManagers() });
    // CPU戦と同じ中断判定。戦績の対象外にするため印の種類を分ける。
    beginMatch(ids, 'tower');
    const matchId = liveId;
    function finish(st) {
      // ほかのタブが片付けた対戦は二重に記録しない(CPU戦の settle と同じ。端末への保存に失敗しても手元の getSave() を正とする)
      const result = mineStillPending() ? finishTowerMatch(getSave(), matchId, n, st.winner, aliveUnits(st, 'A').length) : null;
      liveId = '';
      if (!result) return 'ほかのタブで記録済みのため、この対戦は記録しません';
      const won = st.winner === 'A';
      if (!setSave(result.save).ok) return '';
      if (result.first) return `${n}階 初勝利！深層の雫 +${result.drops}・星片 +${result.stones}`;
      return won ? `${n}階 勝利` : st.winner === 'draw' ? '引き分け' : '負け';
    }
    runCpuBattle({ state, smart: 1, leaveLabel: '塔にもどる',
      retry: () => startTower(n), onEnd: finish, onSurrender: finish });
  }

  function startPractice() {
    const { hardOn, hardProblem, cpuLv } = ctx.practice;
    if (!canEdit()) return;
    // 相手は本物のキャラからランダムに3人。編成が無ければ自分もランダム(初期値)
    const isHard = hardOn();
    if (isHard && hardProblem()) return;   // 縛りに合っていない
    if (myFighters() && busyElsewhere()) return;
    const mine = myFighters() || randomTeam(Math.random).map(fighter);
    const level = cpuLv;
    const lvl = practiceLevel(level, isHard);   // 裏モード: CPU は必ず賢く、強い組み合わせの上位から
    const total = mine.reduce((a, f) => a + powerOfStats(f.charId, f.stats, f.deep), 0);
    const state = createBattle(mine, buildCpuTeam(lvl.power, Math.random, { ...lvl, avoid: mine.map(f => f.charId) }), { managers: myManagers() });
    const owned = !!myFighters();   // 編成なし(手持ちでないランダムな3人)の練習は、勝っても負けても何も変わらない
    if (owned) beginMatch(mine.map(f => f.charId), 'cpu');   // 途中で閉じたら次に開いたとき負け
    runCpuBattle({
      state, smart: lvl.smart, leaveLabel: '通常戦にもどる', retry: startPractice,
      onEnd: st => {
        if (!owned) return '';
        let note = settle(mine.map(f => f.charId), st, 'A', practiceStoneMult(level, isHard, total));
        // CPU Lv7 以上に勝つと裏モードが出てくる
        if (unlocksHard(getSave(), st.winner, level)) {
          if (!setSave({ ...getSave(), hardUnlocked: true }).ok) return note;
          note += '。通常戦に「裏モード」が出現しました！';
        }
        return note;
      },
      onSurrender: st => (owned ? settle(mine.map(f => f.charId), st, 'A', 1, 'cpu', true) : ''),
    });
  }

  // CPU が B を動かすバトル(通常戦・塔・強敵戦)。onEnd(決着した state) と onSurrender(負けにした state) は結果画面の1行を返す
  function runCpuBattle(cpu) {
    if (nav.current().id === 'battle') nav.replace('battle', { cpu });
    else nav.go('battle', { cpu });
  }
  function openCpuBattle({ raidEvent, tally = null, state, smart, onEnd, onSurrender, leaveLabel = 'もどる', retry = null, retryLabel, surrenderText }) {
    // 相手(CPU)は必殺技が撃てれば撃ち、それ以外は使える技からランダム
    const cpu = s => submit(s, 'B', cpuCommands(s.state, 'B', Math.random, { smart }), Date.now()).session;
    let session = cpu(createSession(state, Date.now()));
    let guideSince = null;
    let playing = false, note = '';
    audio.playBgm('bgm-battle');

    const handle = r => {
      if (!r.result) { session = r.session; return; }
      session = r.session;
      playing = true;
      if (r.result.state.winner) note = onEnd(r.result.state) || '';
      screen.showTurn(r.result, () => {
        playing = false;
        session = restartTimer(session, guideSince ?? Date.now());
        if (!session.state.winner) session = cpu(session);
      });
    };

    const screen = mountBattle($('battle'), {
      state, mySide: 'A', audio, tally,
      onGuide: raidEvent && (() => {
        guideSince = Date.now();
        showRaidGuide(raidEvent, () => {
          session = { ...session, deadline: session.deadline + (Date.now() - guideSince) };
          guideSince = null;
        });
      }),
      settings: ctx.settings,
      onSettings: updateSettings,
      onSubmit: cmds => handle(submit(session, 'A', cmds, Date.now())),
      resultNote: () => note,
      onSurrender: () => {
        if (session.state.winner) return;   // 決着の再生中は、もう精算済み
        clearInterval(loop);
        note = onSurrender({ ...session.state, winner: 'B' }) || '';
        screen.endMatch('B', '降参しました');
      },
      onLeave: nav.back,
      leaveLabel,
      onRetry: retry,
      ...(retryLabel ? { retryLabel } : {}),
      ...(surrenderText ? { surrenderText } : {}),
    });
    const loop = setInterval(() => {
      if (playing || guideSince !== null) return;
      handle(tick(session, Date.now(), { A: screen.currentCommands() }));
      screen.setRemaining(remainingMs(session, Date.now()));
    }, 250);
    return { close() { clearInterval(loop); screen.destroy(); } };
  }

  // 強敵戦: 自分の編成で、強敵の残り HP から最大 maxTurns ターン。途中で閉じたら何も入らない(対戦中の印は付けない)
  // total: みんなで倒すレイド(ev.kind === 'raid')のときの、全員の合計ダメージ(サーバーから読んだ値)
  function startRaid(ev, total) {
    if (!canEdit()) return;
    const e = eventState(Date.now());
    if (!e || e.phase !== 'open' || e.ev.id !== ev.id) return nav.current().id === 'battle' ? nav.back() : nav.replace('event');
    const mine = myFighters();
    if (!mine || busyElsewhere()) return;
    if (ev.kind === 'raid') return startSharedRaid(ev, mine, total);
    const lv = evSave(getSave(), ev).boss.lv, startHp = bossHpLeft(getSave(), ev);
    const boss = { ...bossFighter(ev, lv), hp: startHp };
    const ids = mine.map(f => f.charId);
    const state = createBattle(mine, [boss], { lastTurn: ev.maxTurns, raid: true, managers: myManagers() });
    const settleRaid = st => {
      const { damage, killed, ...r } = settleRaidBattle(getSave(), ev, st, startHp, ids);
      if (!setSave(r.save).ok) return '';
      return [`与えたダメージ ${damage.toLocaleString('ja-JP')}`, `${ev.medal.name} +${r.medals.total}${r.medals.bonusPct ? `(特効 +${r.medals.bonusPct}%)` : ''}`,
        ...(killed ? [`撃破！ 強敵が Lv${lv + 1} になった`] : []),
        ...(r.firstKill ? [`初撃破ボーナス ${ev.medal.name} +${r.firstKill.medals}${r.firstKill.stones ? `・星片 +${r.firstKill.stones}` : ''}`] : [])].join('・');
    };
    runCpuBattle({
      state, smart: 1, leaveLabel: 'イベントにもどる', retry: () => startRaid(ev), retryLabel: 'もう一度挑む',
      surrenderText: '挑戦をやめますか？ ここまでのダメージは強敵に残ります',
      onEnd: settleRaid, onSurrender: settleRaid,
    });
  }

  // 次の累計ダメージのミッションまでの残り(なければ出さない)
  const nextGoal = (ev, damage) => {
    const m = ev.missions.find(x => x.kind === 'damage' && x.goal > damage);
    return m ? [`累計 ${m.goal.toLocaleString('ja-JP')} まであと ${(m.goal - damage).toLocaleString('ja-JP')}`] : [];
  };
  // みんなで倒すレイド(2026-12-25): ボス+子分2匹。数えるのはボスへのダメージだけ。子分を2匹倒すとボスが無防備
  function startSharedRaid(ev, mine, total) {
    const { lv, left } = raidBoss(ev, Math.max(0, total || 0));
    const foes = raidFoes(ev, lv, left, makeRng((Date.now() >>> 0) ^ 0x5eed));
    const ids = mine.map(f => f.charId);
    const opts = raidOptions(ev, lv);
    const state = createBattle(mine, foes, { ...opts, managers: myManagers() });
    toast(`弱点: ${opts.weakness} ×${BALANCE.raid.weakness}`);
    const before = evSave(getSave(), ev);
    const tally = { unit: state.units.find(u => u.charId === ev.boss).id, start: left, best: before.raidBest };
    const settle = st => {
      const { damage, killed, medals, save } = settleSharedRaid(getSave(), ev, st, left, ids);
      if (damage && !setSave(save).ok) return '';
      if (killed) recordKill(ev, lv, save);
      ctx.onRaidDamage?.(ev);   // サーバーへ送る(Task 6)
      // 1行目: ダメージとメダル / とどめ / 自己ベスト・次のミッションまで(2026-12-30)
      const goal = [...(before.raidBest > 0 && damage > before.raidBest ? ['自己ベスト更新！'] : []), ...nextGoal(ev, before.damage + damage)];
      return [[`ボスに与えたダメージ ${damage.toLocaleString('ja-JP')}`, `${ev.medal.name} +${medals.total - (killed ? ev.medal.killBonus : 0)}${medals.bonusPct ? `・特効 +${medals.bonusPct}%` : ''}`].join('・'),
        ...(killed ? [`とどめボーナス メダル +${ev.medal.killBonus}・星片 +${ev.medal.killStones}`] : []),
        ...(goal.length ? [goal.join('・')] : [])].join('\n');
    };
    runCpuBattle({
      raidEvent: ev, tally, state, smart: 1, leaveLabel: 'イベントにもどる', retry: () => challengeRaid({ getSave, startRaid, nav, button: $('battle').querySelector('.result-btns .primary') }, ev), retryLabel: 'もう一度挑む',
      surrenderText: '挑戦をやめますか？ ここまでのボスへのダメージは数えます',
      onEnd: settle, onSurrender: settle,
    });
  }

  // ---- オンライン対戦 ----
  // 通信(TURN)の設定。リポジトリには置かず、端末に保存する
  const TURN_KEY = 'cb-turn';
  function loadTurn() {
    const t = readJson(storage, TURN_KEY, {});
    return { app: String(t.app || ''), key: String(t.key || '') };
  }
  function saveTurn(t) { writeJson(storage, TURN_KEY, t); }
  // extra: フレンド対戦のときの追加(startOnline の title・onCode・onCleanup と、friend: { uid, me })
  function online(mode, initialCode = '', extra = {}) {
    if (!canEdit()) return;
    const deep = extra.friend?.deep === true;
    const save = getSave(), ids = activeTeam(save);
    const team = ids ? (deep ? fightersOf(save, ids) : onlineFightersOf(save, ids)) : null;
    if (busyElsewhere()) return;
    if (!team && !initialCode) {
      // バトルの入口から: その場で知らせて、編成へ案内する
      const p = document.createElement('p');
      p.textContent = '対戦するには、先に「編成」で3人選んでください。';
      openModal({ title: 'フレンド戦', body: p, actions: [{ label: '編成へ', primary: true, onClick: () => { nav.go('teams'); } }, { label: 'キャンセル' }] });
      return;
    }
    if (!team) {
      nav.tab('home');
      renderHomeTeam(initialCode
        ? `部屋 ${initialCode} に入るには、先に「編成」で3人選んでから、もう一度招待リンクを開いてください`
        : '対戦するには、先に「編成」で3人選んでください');
      return;
    }
    // フレンド対戦: つながった後に2人ともチームを選ぶ(2027-01-02)。最初はホームの編成が入っている
    const pick = extra.friend ? {
      title: `${extra.friend.name || ''}さんと対戦`,
      chars: Object.keys(save.roster).filter(id => Object.hasOwn(CHARACTERS, id)),
      initial: ids || [], teachers: ownedTeachers(save),
      check: picked => teamError(getSave(), picked),
      ownOf: id => { const own = getSave().roster[id]; return deep ? own : { ...own, deep: undefined }; },
      build: picked => (deep ? fightersOf(getSave(), picked) : onlineFightersOf(getSave(), picked)),
    } : null;
    const params = { mode, options: lobbyOptions(ctx, team, {
      initialCode, deep, pick, manager: myManager(save),
      turn: loadTurn,
      onMatchStart: () => beginMatch(team.map(f => f.charId), 'online'),   // 前の印が残っていれば先に負けにする
      onMatchEnd: (state, side, { surrendered } = {}) => settle(team.map(f => f.charId), state, side, 1, 'online', surrendered),
      onMatchVoid: () => { if (mineStillPending()) setSave(clearMatch(getSave())); liveId = ''; },   // どちらの負けとも言えない切断: 記録しない
      ...friendMatch(extra.friend),
      ...extra,
    }) };
    nav.go('lobby', params);
    return params.session;
  }

  // ---- フレンド(2026-12-14) ----
  // フレンドとの対戦は石・Lv が変わらず、勝敗とランク経験値だけ。リアルタイムは部屋を作った側(A)が記録を書く
  function friendMatch(friend) {
    if (!friend) return {};
    return {
      fixedSpeed: PVP_SPEED,   // フレンド対戦は常に2倍速
      onMatchStart: () => {},
      onMatchVoid: () => {},
      onMatchEnd: (state, side, { hello, surrendered } = {}) => {
        // ホスト: 部屋に入ってきたのが申し込んだフレンド本人のときだけ記録する(部屋コードを当てた別の人なら記録しない)
        if (side === 'A' && hello?.uid !== friend.uid) return '申し込んだ相手と違う人が入ったので、記録しませんでした';
        const note = settleFriend(state, side, surrendered);
        if (side !== 'A') return note;
        addResult(pairId(friend.me, friend.uid), { winner: winnerUid(state.winner, { A: friend.me, B: friend.uid }) })
          .catch(() => {});
        return note;
      },
    };
  }
  const teamFirst = () => { if (nav.current().id !== 'friends') nav.go('friends'); $('fr-msg').textContent = '先に「編成」で3人選んでください'; };

  // 招待リンクで開かれたとき: 通信設定を保存し、アドレス欄から鍵を消してから参加画面へ
  function openInvite() {
    const inv = parseInvite(location.hash);
    // 通信設定は、まだ何も入れていない人だけ保存する(知らない人のリンクで、自分の設定を書き換えられないように)
    if (inv.app && inv.key && !loadTurn().key) saveTurn({ app: inv.app, key: inv.key });
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    // 対戦中や部屋の画面にいるときは割り込まない
    if (inv.room && ctx.onTabScreen()) online('join', inv.room);
  }

  return {
    startPractice, startTower, startRaid, openCpuBattle, loadTurn, saveTurn, openInvite, settleStale,
    get liveTimer() { return liveTimer; },
    friendHandlers: {
      onRealtime: f => {
        if (!myFighters()) { teamFirst(); return; }
        let inviteId = null, unwatch = null, timer = null, done = false, answered = false;
        const lobby = online('host', '', {
          friend: f, title: `${f.name}さんに申し込み中`,
          onCode: async code => {
            try {
              inviteId = await sendInvite({ to: f.uid, deep: f.deep, room: code, turn: loadTurn() });
              if (done) { dropInvite(inviteId); return; }
              // 返事(断る・受ける)が来たら「返事がありません」で上書きしない(返事が timer を入れる前に届くこともある)
              const stop = await watchInvite(inviteId, inv => {
                if (inv?.state === 'no') { answered = true; clearTimeout(timer); lobby?.status(`${f.name}さんに断られました`); }
                else if (inv?.state === 'ok') { answered = true; clearTimeout(timer); lobby?.status('接続しています…'); }
              });
              if (done) { stop(); return; }   // 見張りを始める間に部屋を出た(後片付けはもう済んでいる)
              unwatch = stop;
              if (!answered) timer = setTimeout(() => lobby?.status('返事がありません'), INVITE_MS);
            } catch { lobby?.status('申し込みを送れませんでした'); }
          },
          onCleanup: () => {
            if (done) return;
            done = true;
            clearTimeout(timer); unwatch?.();
            if (inviteId) dropInvite(inviteId);
          },
        });
      },
      onAccept: inv => {
        if (!myFighters()) { teamFirst(); return; }
        // 部屋を作った人の通信設定(TURN)でつなぐ。自分の uid を hello で送り、相手が本人確認に使う
        online('join', inv.room, { friend: inv, title: `${inv.name}さんと対戦`, helloExtra: { uid: inv.me },
          turn: () => (inv.turn?.app && inv.turn?.key ? inv.turn : loadTurn()) });
      },
    },
  };
}
