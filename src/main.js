import { createSaveGateway } from './ui/save-gateway.js';
import { createNav } from './ui/nav.js';
import { setTeamWarning } from './ui/home-team.js';
import { createBattle } from './battle/state.js';
import { CHARACTERS } from './data/characters.js';
import { createSession, submit, tick, remainingMs, restartTimer } from './battle/session.js';
import { mountBattle } from './ui/battle-screen.js';
import { createAudio, loadSettings, saveSettings } from './ui/audio.js';
import { parseInvite } from './net/protocol.js';
import { loadSync, canPreviewHome, canChangeSave } from './game/sync.js';
import { loadSave, SAVE_KEY } from './game/save.js';
import { TOWER } from './data/tower.js';
import { buildTowerTeam, finishTowerMatch, towerProblem } from './game/tower.js';
import { settleBattle, startMatch, settlePending, clearMatch, matchLive } from './game/outcome.js';
import { cpuCommands } from './battle/ai.js';
import { CPU_MAX, cpuLevel, buildCpuTeam } from './game/cpu.js';
import { cpuWord, practiceLevel, practiceStoneMult, unlocksHard } from './game/practice.js';
import { powerOfStats } from './game/power.js';
import { recordBattle, resultOf, rankText, rankOf } from './game/profile.js';
import { profileBadge } from './ui/profile-screen.js';
import { createFriends } from './ui/friends-screen.js';
import { createCloud } from './ui/account-screen.js';
import { addResult, sendInvite, watchInvite, dropInvite } from './net/firebase.js';
import { pairId, winnerUid, INVITE_MS } from './game/friends.js';
import { HARD_RULES, hardRule } from './game/hard.js';
import { aliveUnits } from './battle/state.js';
import { EVENTS } from './data/events.js';
import { fmtLeft } from './ui/event-screen.js';
import { missionStatus, eventState, evSave, bossFighter, bossHpLeft, settleAttempt } from './game/event.js';
import { titleText, hasVoice, costumeOf } from './game/shop.js';
import { portrait, setCostumeSource } from './ui/portrait.js';
import { icon } from './ui/icons.js';
import { openModal, closeModals } from './ui/modal.js';
import { onLongPress, showCharDetail } from './ui/char-detail.js';
import { homeLinesOf, homeCharId, pickLine, homeVoiceCue } from './game/home.js';
import { activeTeam, activeSlot, fightersOf, onlineFightersOf, randomTeam } from './game/teams.js';
import { $, el, amounts } from './ui/dom.js';
import { readText, writeText } from './game/prefs.js';
import homeScreen from './ui/screens/home.js';
import upgradeScreen from './ui/screens/upgrade.js';
import gachaScreen from './ui/screens/gacha.js';
import arenaScreen from './ui/screens/arena.js';
import shopScreen from './ui/screens/shop.js';
import rosterScreen from './ui/screens/roster.js';
import deepScreen from './ui/screens/deep.js';
import teamsScreen from './ui/screens/teams.js';
import stonesScreen from './ui/screens/stones.js';
import practiceScreen from './ui/screens/practice.js';
import towerScreen from './ui/screens/tower.js';
import eventScreen from './ui/screens/event.js';
import menuScreen from './ui/screens/menu.js';
import profileScreen from './ui/screens/profile.js';
import newsScreen, { drawNewsBadge } from './ui/screens/news.js';
import friendsScreen from './ui/screens/friends.js';
import itemsScreen from './ui/screens/items.js';
import rulesScreen from './ui/screens/rules.js';
import settingsScreen, { bindSettings } from './ui/screens/settings.js';
import creditsScreen from './ui/screens/credits.js';
import dataScreen, { bindData } from './ui/screens/data.js';
import accountScreen from './ui/screens/account.js';
import lobbyScreen from './ui/screens/lobby.js';
import battleScreen from './ui/screens/battle.js';

// 公開の直後は、ブラウザが古い index.html と新しいプログラムを混ぜて読むことがある。画面の部品が足りなければ1回だけ読み込み直す
if (!$('topbar') || !$('arena') || !$('btn-friends-menu') || !$('deep') || !$('upgrade') || !$('event') || !$('account') || !$('tower') || !$('arena-tower') || !$('arena-event')) {
  let again = false;
  try { again = !sessionStorage.getItem('cb-reloaded'); if (again) sessionStorage.setItem('cb-reloaded', '1'); } catch { /* 読み込み直さない */ }
  if (again) location.reload();
  throw new Error('index.html が古い版です。読み込み直してください');
}
try { sessionStorage.removeItem('cb-reloaded'); } catch { /* 無視 */ }
const fighter = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
// 並べ替え(表示用。Math.random)
const storage = (() => { try { return window.localStorage; } catch { return null; } })();

let settings = loadSettings(storage);
const AC = window.AudioContext || window.webkitAudioContext;
const audio = createAudio({ settings, ctx: AC ? new AC() : null });
function updateSettings(next) {
  settings = { ...next };
  saveSettings(storage, settings);
  audio.setSettings(settings);
}

// ---- セーブデータ ----
// 初めて開いた(まだセーブが無い)か。初めての人には更新履歴(お知らせ)を自動で開かない(2026-12-16 レビュー)
const firstRun = (() => { try { return !storage?.getItem(SAVE_KEY); } catch { return true; } })();
let save = loadSave(storage);
const getSave = () => save;
// コスチューム(2026-12-16): メニューの画面の絵は、使っているコスチュームの絵にする(バトルの札は元の絵)
setCostumeSource(id => costumeOf(save, id));
let warnedNewer = false, warnedStorage = false;
const preview = canPreviewHome(!firstRun, loadSync(storage));
let syncing = true;
const canEdit = () => canChangeSave(syncing, blockedNow);
let cloudDiffers = false;
const { setSave, replaceSave, onStorage } = createSaveGateway({
  storage, getSave, canEdit, drawWallet,
  apply: next => { save = next; },
  send: (prev, next) => cloud.changed(prev, next),
  notify: (next, refreshCurrent) => nav.saveChanged(next, refreshCurrent),
  received: changed => { if (syncing) cloudDiffers = changed; },
  warn(reason, source) {
    if (reason === 'stale' && source === 'local') {
      if (warnedNewer) return;
      warnedNewer = true;
      alert('新しい版のゲームでデータが保存されています。ページを読み込み直します');
      location.reload();
      return;
    }
    // 編集できない間(同期中・別の端末)は今までどおり黙って何もしない。端末に書けないことは自分の操作のときに1回だけ知らせる
    if (reason === 'storage' && source === 'local' && !warnedStorage) {
      warnedStorage = true;
      alert('端末に保存できませんでした');
    }
  },
});
let blockedNow = false;   // 別の端末で開かれて止まっている
// アカウントとクラウドのセーブ(2026-12-16)。起動の最後に cloud.start() で、連携と同期が済んでからゲームに入る
const cloud = createCloud({
  storage, getSave, replaceSave, show: id => nav.tab(id), audio,
  hasLocalSave: () => !firstRun,
  onEnter: () => enterGame(),
  onNameChange: () => { if (!$('home').hidden) renderHomeProfile(); },
  onBlock: () => { blockedNow = true; },
});
// 別のタブ(や別に開いたアプリ)で保存されたら、こちらも読み直す。古い内容で上書きしないため
window.addEventListener('storage', onStorage);

// ---- 画面とタブ ----
const ctx = {
  canEdit, getSave, setSave, audio,
  storage, cloud, get nav() { return nav; }, get friends() { return friends; },
  get deepReady() { return DEEP_READY; },
  get settings() { return settings; }, updateSettings, loadTurn, saveTurn,
  renderHomeChar, renderHomeProfile, renderHomeTeam, renderPracticeTeam,
  drawArena, showTeam, startTower, startRaid, openCpuBattle,
  get liveTimer() { return liveTimer; }, get blocked() { return blockedNow; },
  goGacha: () => nav.tab('gacha'), goTeams: () => nav.go('teams'),
  needTeam: () => !activeTeam(save),
};
const screens = {
  home: homeScreen,
  upgrade: upgradeScreen,
  gacha: gachaScreen,
  arena: arenaScreen,
  shop: shopScreen,
  roster: rosterScreen,
  deep: deepScreen,
  teams: teamsScreen,
  stones: stonesScreen,
  practice: practiceScreen,
  tower: towerScreen,
  event: eventScreen,
  menu: menuScreen,
  profile: profileScreen,
  news: newsScreen,
  friends: friendsScreen,
  items: itemsScreen,
  rules: rulesScreen,
  settings: settingsScreen,
  credits: creditsScreen,
  data: dataScreen,
  account: accountScreen,
  lobby: lobbyScreen,
  battle: battleScreen,
};
const nav = createNav({ screens, render, ctx, canNavigate: id => !blockedNow || id === 'account' });
const onTabScreen = () => screens[nav.current()?.id]?.tabbar;
// 上の帯の数(星片・飴)。お金が動く所の後でも呼ぶ
function drawWallet() {
  $('topbar-stars').textContent = save.stones.toLocaleString('ja-JP');
  $('topbar-candy').textContent = save.candy.toLocaleString('ja-JP');
}
// 画面を出した時刻。出した直後の押し(2回押しの2回目)を、新しい画面のボタンが拾わないように
let shownAt = 0;
const justShown = () => Date.now() - shownAt < 350;
let hideScreen;
function render({ id, title, tabbar: tabbed, show, homeBar, neon = true, invites = tabbed }, state) {
  closeModals();
  for (const o of document.querySelectorAll('.cd-overlay')) o.remove();   // ガチャ詳細・キャラ詳細の重ね表示も閉じる
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;

  shownAt = Date.now();
  $('app').classList.toggle('tabbed', tabbed);
  $('app').classList.toggle('neon', neon);
  $('tabbar').hidden = !tabbed;
  $('topbar').hidden = !tabbed;
  $('topbar-title').textContent = title;
  setBack(state.canBack ? () => { audio.playSe('se-tap'); nav.back(); } : null);
  $('menu-btn').hidden = !tabbed || !!homeBar;
  $('btn-news').hidden = $('btn-home-menu').hidden = !homeBar;
  $('home-profile').hidden = !homeBar;          // ホームだけ、上の帯の左にプロフィール
  drawWallet();
  const tab = tabbed ? state.tab : null;
  for (const b of $('tabbar').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === tab);

  // 対戦の申し込みは、タブの画面とフレンドの画面でだけ出す(対戦中などに残らないように)
  if (!invites) { try { friends.hideInvite(); } catch { /* 起動直後はまだ無い */ } }

  // メニューから戻るときも、保持した画面の表示だけは再開する。
  hideScreen?.();
  hideScreen = show?.(ctx);

}
// 深層解放(2026-12-15): 高難度コンテンツ(深層の雫が手に入る)と一緒に公開するまで隠す
const DEEP_READY = true;   // dev だけ true(開発用サイトで見るため。main にマージするときは false に戻す)

// 上の帯のタイトルの左の戻る矢印(2026-12-15)。fn が null なら隠す
function setBack(fn) { const b = $('topbar-back'); b.onclick = fn || null; b.hidden = !fn; }
$('topbar-back').append(icon('back'));

$('menu-btn').append(icon('menu'));
document.querySelector('#menu .m-pic-news:not(.m-pic-friends)').append(icon('news'));
document.querySelector('#menu .m-pic-friends').append(icon('friends'));
for (const b of $('tabbar').querySelectorAll('button')) {
  b.prepend(icon(b.dataset.icon));
  b.addEventListener('click', () => { if (justShown()) return; audio.playSe('se-tap'); nav.tab(b.dataset.tab); });
}
$('menu-btn').addEventListener('click', () => { audio.playSe('se-tap'); nav.go('menu'); });
$('menu-close').addEventListener('click', nav.back);

// CPU戦タブ: 使う編成を顔で見せる・CPU の強さ(Lv1〜10)を選ぶ
const CPU_KEY = 'cb-cpu-level';
let cpuLv = Math.min(CPU_MAX, Math.max(1, parseInt(readText(storage, CPU_KEY), 10) || 1));
const myTotal = () => (myFighters() || []).reduce((a, f) => a + powerOfStats(f.charId, f.stats, f.deep), 0);
function renderPracticeTeam() {
  const ids = activeTeam(save);
  const box = $('practice-team');
  const team = myFighters();
  if (!ids) box.replaceChildren(el('p', 'p-empty', '編成なし。ランダムな3人で戦い、星片と Lv は変わりません'));
  else {
    box.replaceChildren(...team.map(f => {
      const c = CHARACTERS[f.charId], d = el('div', 'pt-member');
      const info = el('div', 'pt-info');
      info.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank), el('b', 'nm', c.name), el('span', 'pw', `戦闘力 ${powerOfStats(f.charId, f.stats, f.deep)}`));
      d.append(portrait({ ...c, charId: f.charId }, 'bust'), info);
      // 長押しで詳細。その場で Lv強化・覚醒・ステータスもできる(画面は移らない。2026-12-18)
      onLongPress(d, () => showCharDetail(f.charId, save.roster[f.charId], { grow: { getSave, setSave, audio, onChange: renderPracticeTeam } }));
      return d;
    }));
  }
  $('practice-power').textContent = ids ? `合計 戦闘力 ${myTotal()}` : '';
  $('cpu-lv').textContent = `Lv ${cpuLv}`;
  $('cpu-desc').textContent = cpuWord(cpuLv);
  $('cpu-minus').disabled = cpuLv <= 1;
  $('cpu-plus').disabled = cpuLv >= CPU_MAX;
  const mine = myTotal();
  const mult = Math.round(practiceStoneMult(cpuLv, hardOn(), mine) * 100) / 100;
  $('cpu-note').replaceChildren(...amounts(ids
    ? `相手の戦闘力 約${cpuLevel(cpuLv).power}\n勝利報酬 星片 ×${mult}`
    : ''));
  $('btn-practice').disabled = false;
  renderHard();
  $('btn-practice').textContent = hardOn() ? '裏モードで戦う' : '戦う';
}
// 裏モード: CPU Lv7 以上に勝つと出てくる。縛りを選んで戦う(選んだものは覚えておく)
const HARD_KEY = 'cb-hard';
let hard = (() => { try { return JSON.parse(readText(storage, HARD_KEY)) || {}; } catch { return {}; } })();
hard = { on: hard.on === true, rule: hardRule(hard.rule).id };
const saveHard = () => writeText(storage, HARD_KEY, JSON.stringify(hard));
const hardOn = () => !!save.hardUnlocked && hard.on;
// 裏モードで今の編成が縛りに合っているか。合っていなければ理由
function hardProblem() {
  const ids = activeTeam(save);
  if (!ids) return '裏モードは編成が必要です';
  return hardRule(hard.rule).check(save, ids);
}
function renderHard() {
  const box = $('hard-box');
  box.hidden = !save.hardUnlocked;
  $('practice').classList.toggle('with-hard', !box.hidden);   // 裏モードの欄があるときは詰めて表示
  if (box.hidden) return;
  const r = hardRule(hard.rule);
  $('hard-toggle').textContent = hard.on ? '裏モード ON' : '裏モード OFF';
  $('hard-toggle').classList.toggle('on', hard.on);
  $('hard-rule-row').hidden = !hard.on;
  $('hard-name').textContent = `縛り: ${r.name}`;
  const p = hard.on ? hardProblem() : '';
  $('hard-msg').textContent = p || '';
  $('btn-practice').disabled = !!p;
}
$('hard-toggle').addEventListener('click', () => { hard.on = !hard.on; saveHard(); audio.playSe('se-tap'); renderPracticeTeam(); });
const stepRule = d => {
  const i = HARD_RULES.findIndex(r => r.id === hard.rule);
  hard.rule = HARD_RULES[(i + d + HARD_RULES.length) % HARD_RULES.length].id;
  saveHard(); audio.playSe('se-tap'); renderPracticeTeam();
};
$('hard-prev').addEventListener('click', () => stepRule(-1));
$('hard-next').addEventListener('click', () => stepRule(1));

const setCpuLv = n => {
  cpuLv = Math.min(CPU_MAX, Math.max(1, n));
  writeText(storage, CPU_KEY, String(cpuLv));
  audio.playSe('se-tap');
  renderPracticeTeam();
};
$('cpu-minus').addEventListener('click', () => setCpuLv(cpuLv - 1));
$('cpu-plus').addEventListener('click', () => setCpuLv(cpuLv + 1));

// ---- ホームのキャラとセリフ(2026-12-15 UI 大改善) ----
// 開くたびにキャラを決め(プロフィールのアイコン → 無ければランダム)、絵を押すと次のセリフと声(声のファイルが無ければ文字だけ)
let homeChar = null, homeLine = -1;
function sayHome(voice) {
  const friend = CHARACTERS[homeChar].friend, lines = homeLinesOf(friend, hasVoice(save, friend));   // 追加ボイスを持っていればセリフが増える
  if (!lines.length) { $('home-bubble').hidden = true; return; }
  homeLine = pickLine(lines.length, homeLine);
  $('home-bubble').hidden = false;
  $('home-speaker').textContent = CHARACTERS[homeChar].name;
  $('home-line').textContent = lines[homeLine];
  $('home-bubble').classList.remove('pop'); void $('home-bubble').offsetWidth; $('home-bubble').classList.add('pop');
  if (voice) { audio.playSe('se-tap'); audio.playVoice(friend, homeVoiceCue(homeLine)); }   // 声のファイルがまだ無くても、押した音は鳴る
}
function renderHomeChar() {
  homeChar = homeCharId(save);
  homeLine = -1;
  $('home-stage').replaceChildren(portrait({ ...CHARACTERS[homeChar], charId: homeChar }, 'bust'));
  sayHome(false);
}
$('home-stage').addEventListener('click', () => sayHome(true));
$('home-stage').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sayHome(true); } });
// 押したら効果音を鳴らして f(画面を出した直後の押し間違いは無視)
const tapGo = (id, f) => $(id).addEventListener('click', () => { if (justShown()) return; audio.playSe('se-tap'); f(); });
tapGo('home-event', () => { nav.go('event'); });
tapGo('btn-home-teams', () => { nav.go('teams'); });

tapGo('btn-shop', () => nav.tab('shop'));
tapGo('btn-home-menu', () => nav.go('menu'));
for (const b of document.querySelectorAll('#home [data-icon], #btn-news, #btn-home-menu')) b.prepend(icon(b.dataset.icon));

// ホームに「使う編成」を出す
function renderHomeTeam(warn = '') {
  const ids = activeTeam(save);
  const box = $('home-team');
  setTeamWarning(box, warn);
  if (!warn && !ids) {
    for (let i = 0; i < 3; i++) box.append(el('span', 'portrait empty-slot'));
    box.append('未編成');
  } else if (!warn) {
    box.replaceChildren(...ids.map(id => portrait({ ...CHARACTERS[id], charId: id }, 'bust')));
    const total = el('span', 'home-total', '編成 ' + (activeSlot(save) + 1));
    total.append(el('b', null, myTotal().toLocaleString('ja-JP')));
    box.append(total);
  }
  drawEventBadge();
}
// 練習・対戦に使うチーム。編成が無ければ null
const myFighters = () => { const ids = activeTeam(save); return ids ? fightersOf(save, ids) : null; };
// オンライン対戦(部屋・フレンドのリアルタイム・フレンドの防衛編成)に使うチーム。深層解放は使わない(2026-12-17)
const myOnlineFighters = () => { const ids = activeTeam(save); return ids ? onlineFightersOf(save, ids) : null; };

// CPU戦: 自分 = A、相手 = B(CPU。Lv に合わせた強さのチームと賢さ)
// 決着したときの石・レベルの増減(練習・オンライン対戦共通)。結果画面に出す1行を返す
// mode: 勝敗の記録の種類。surrendered: 降参(ランク経験値なし)
// ---- 対戦中の印(2026-12-14) ----
// タブを2つ開いても、1回の対戦が「途中で閉じた負け」と「勝ち」の両方で記録されないようにする。
// 対戦中のタブは cb-live に { id, at } を書き続ける(バトル画面を離れたら止まる)。新しい印がある間は、
// ほかのタブは前回の対戦を負けにせず、新しい対戦も始めない
const LIVE_KEY = 'cb-live';
let liveId = '', liveTimer = null;
const readLive = () => { try { return JSON.parse(readText(storage, LIVE_KEY) || 'null'); } catch { return null; } };
const otherTabLive = () => matchLive(save, readLive(), Date.now()) && save.pendingMatch.id !== liveId;
function beat() {
  if (!liveId || $('battle').hidden) { clearInterval(liveTimer); liveTimer = null; return; }
  writeText(storage, LIVE_KEY, JSON.stringify({ id: liveId, at: Date.now() }));
}
// 前回の対戦が途中で終わっていたら負けにする(ほかのタブで対戦中なら、そのまま)
const settleStale = s => (otherTabLive() ? { save: s, note: '' } : settlePending(s));
function beginMatch(ids, mode) {
  liveId = Math.random().toString(36).slice(2, 10);
  setSave(startMatch(settleStale(save).save, ids, mode, liveId));
  clearInterval(liveTimer);
  liveTimer = setInterval(beat, 4000);
  setTimeout(beat, 0);
}
// この対戦の印がもう無い(ほかのタブが片付けた)なら、二重に記録しない
const mineStillPending = () => !liveId || save.pendingMatch?.id === liveId;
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
  const r = settleBattle(save, { ids, winner: state.winner, mySide, alive: aliveUnits(state, mySide).length, stoneMult, mode, surrendered });
  if (!setSave(r.save).ok) return '';
  return r.text;
}
// フレンド戦: 石は変わらず、勝敗とランク経験値だけ
function settleFriend(state, mySide, mode, surrendered = false) {
  const k = recordBattle(save, mode, resultOf(state.winner, mySide), { surrendered });
  if (!setSave(k.save).ok) return '';
  return rankText(k);
}

function startTower(n) {
  if (!canEdit()) return;
  if (!DEEP_READY) return;
  if (busyElsewhere()) return;
  const ids = activeTeam(save);
  if (towerProblem(save, n, ids)) return nav.current().id === 'battle' ? nav.back() : nav.replace('tower');
  const state = createBattle(fightersOf(save, ids), buildTowerTeam(n));
  // CPU戦と同じ中断判定。戦績の対象外にするため印の種類を分ける。
  beginMatch(ids, 'tower');
  const matchId = liveId;
  function finish(st) {
    // ほかのタブが片付けた対戦は二重に記録しない(CPU戦の settle と同じ。端末への保存に失敗しても手元の save を正とする)
    const result = mineStillPending() ? finishTowerMatch(save, matchId, n, st.winner, aliveUnits(st, 'A').length) : null;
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
  if (!canEdit()) return;
  // 相手は本物のキャラからランダムに3人。編成が無ければ自分もランダム(初期値)
  const isHard = hardOn();
  if (isHard && hardProblem()) return;   // 縛りに合っていない
  if (myFighters() && busyElsewhere()) return;
  const mine = myFighters() || randomTeam(Math.random).map(fighter);
  const level = cpuLv;
  const lvl = practiceLevel(level, isHard);   // 裏モード: CPU は必ず賢く、強い組み合わせの上位から
  const total = mine.reduce((a, f) => a + powerOfStats(f.charId, f.stats, f.deep), 0);
  const state = createBattle(mine, buildCpuTeam(lvl.power, Math.random, lvl));
  const owned = !!myFighters();   // 編成なし(手持ちでないランダムな3人)の練習は、勝っても負けても何も変わらない
  if (owned) beginMatch(mine.map(f => f.charId), 'cpu');   // 途中で閉じたら次に開いたとき負け
  runCpuBattle({
    state, smart: lvl.smart, leaveLabel: '通常戦にもどる', retry: startPractice,
    onEnd: st => {
      if (!owned) return '';
      let note = settle(mine.map(f => f.charId), st, 'A', practiceStoneMult(level, isHard, total));
      // CPU Lv7 以上に勝つと裏モードが出てくる
      if (unlocksHard(save, st.winner, level)) {
        if (!setSave({ ...save, hardUnlocked: true }).ok) return note;
        note += '。通常戦に「裏モード」が出現しました！';
      }
      return note;
    },
    onSurrender: st => (owned ? settle(mine.map(f => f.charId), st, 'A', 1, 'cpu', true) : ''),
  });
}

// CPU が B を動かすバトル(CPU戦・フレンドの編成との対戦)。onEnd(決着した state) と onSurrender(負けにした state) は結果画面の1行を返す
function runCpuBattle(cpu) {
  if (nav.current().id === 'battle') nav.replace('battle', { cpu });
  else nav.go('battle', { cpu });
}
function openCpuBattle({ state, smart, onEnd, onSurrender, leaveLabel = 'もどる', retry = null, retryLabel, surrenderText }) {
  // 相手(CPU)は必殺技が撃てれば撃ち、それ以外は使える技からランダム
  const cpu = s => submit(s, 'B', cpuCommands(s.state, 'B', Math.random, { smart }), Date.now()).session;
  let session = cpu(createSession(state, Date.now()));
  let playing = false, note = '';
  audio.playBgm('bgm-battle');

  const handle = r => {
    if (!r.result) { session = r.session; return; }
    session = r.session;
    playing = true;
    if (r.result.state.winner) note = onEnd(r.result.state) || '';
    screen.showTurn(r.result, () => {
      playing = false;
      session = restartTimer(session, Date.now());
      if (!session.state.winner) session = cpu(session);
    });
  };

  const screen = mountBattle($('battle'), {
    state, mySide: 'A', audio, settings,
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
    if (playing) return;
    handle(tick(session, Date.now(), { A: screen.currentCommands() }));
    screen.setRemaining(remainingMs(session, Date.now()));
  }, 250);
  return { close() { clearInterval(loop); screen.destroy(); } };
}

// iPhone は最初のタップの後でないと音が出ない
let unlocked = false;
document.addEventListener('pointerdown', () => {
  // iPhone は着信やアプリの切り替えで音が止まり、自分では戻らない。止まっていたらタップのたびに戻す
  // 最初のタップが通常の画面の外(アカウントの画面など)だと曲が始まらなかったので、通常の画面でタップしたら毎回確かめる(鳴っていれば何もしない。2026-12-19)
  if (unlocked) { if (audio.suspended()) audio.unlock(); }
  else { unlocked = true; audio.unlock(); }
  if (onTabScreen()) audio.playBgm('bgm-home');
}, { capture: true });

$('btn-practice').addEventListener('click', startPractice);
$('practice-teams').addEventListener('click', () => { audio.playSe('se-tap'); nav.go('teams'); });

function setBadge(id, count) {
  const badge = $(id);
  badge.hidden = !count;
  badge.textContent = String(count);
}
function faces(ids) {
  return ids.map(charId => portrait({ ...CHARACTERS[charId], charId }, 'face'));
}
function showTeam(card) {
  const ids = activeTeam(save);
  const status = card.querySelector('small');
  status.textContent = ids ? `合計戦闘力 ${myTotal()}` : '編成なし';
  const box = card.id === 'up-teams' ? card.querySelector('.a-pic') : status;
  if (box !== status) box.replaceChildren();
  if (ids) box.prepend(...faces(ids));
}
// ホームとバトルのイベントの札: 開催中・交換所だけ・開催予定
function drawEventBadge() {
  const e = eventState(Date.now());
  const banner = $('home-event');
  const next = EVENTS.filter(ev => Number.isFinite(ev.start) && ev.start > Date.now())
    .sort((a, b) => a.start - b.start)[0];
  const ev = e?.ev ?? next;
  banner.hidden = !ev;
  const card = $('arena-event');
  const status = card.querySelector('small');
  card.disabled = !ev;
  const art = ev ? `url("assets/chars/${ev.limited?.ssr ?? ev.boss}.jpg")` : '';
  card.querySelector('.a-pic').style.backgroundImage = art;
  setBadge('arena-event-badge', e ? missionStatus(save, ev).filter(m => m.done && !m.claimed).length : 0);
  if (!ev) {
    status.textContent = '開催なし';
    return;
  }
  const label = !e ? '開催予定' : e.phase === 'open' ? '開催中' : '交換所';
  const time = e ? fmtLeft(e.ends - Date.now()) : new Date(ev.start).toLocaleString('ja-JP', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo',
  });
  status.textContent = e?.phase === 'open' ? time : label + ' ' + time;
  banner.replaceChildren(el('span', 'event-tag', label), ev.name, el('small', null, time));
  banner.style.setProperty('--art', art);
}
drawEventBadge();
// 強敵戦: 自分の編成で、強敵の残り HP から最大 maxTurns ターン。途中で閉じたら何も入らない(対戦中の印は付けない)
function startRaid(ev) {
  if (!canEdit()) return;
  const e = eventState(Date.now());
  if (!e || e.phase !== 'open' || e.ev.id !== ev.id) return nav.current().id === 'battle' ? nav.back() : nav.replace('event');
  const mine = myFighters();
  if (!mine || busyElsewhere()) return;
  const lv = evSave(save, ev).boss.lv, startHp = bossHpLeft(save, ev);
  const boss = { ...bossFighter(ev, lv), hp: startHp };
  const ids = mine.map(f => f.charId);
  const state = createBattle(mine, [boss], { lastTurn: ev.maxTurns, raid: true });
  const settleRaid = st => {
    const b = st.units.find(u => u.side === 'B');
    const killed = st.winner === 'A';
    const damage = killed ? startHp : Math.max(0, startHp - b.hp);
    const r = settleAttempt(save, ev, { damage, killed, ids });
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
tapGo('up-roster', () => { nav.go('roster'); });
tapGo('up-teams', () => { nav.go('teams'); });
tapGo('up-stones', () => { nav.go('stones'); });

function drawArena() {
  showTeam($('arena-cpu'));
  const best = save.tower?.best ?? 0;
  $('arena-tower').querySelector('small').textContent = best >= TOWER.floors ? '踏破' : `${best + 1}階`;
  if (FRIENDS_READY) friends.refreshShown();
  drawEventBadge();
}
$('arena-tower').hidden = !DEEP_READY;
tapGo('arena-tower', () => { if (DEEP_READY) nav.go('tower'); });
tapGo('arena-cpu', () => nav.go('practice'));
tapGo('arena-friends', () => { if (canEdit()) nav.go('friends'); });
tapGo('arena-event', () => { nav.go('event'); });

// ---- オンライン対戦 ----
// 通信(TURN)の設定。リポジトリには置かず、端末に保存する
const TURN_KEY = 'cb-turn';
function loadTurn() {
  try { const t = JSON.parse(readText(storage, TURN_KEY) || '{}'); return { app: String(t.app || ''), key: String(t.key || '') }; }
  catch { return { app: '', key: '' }; }
}
function saveTurn(t) { writeText(storage, TURN_KEY, JSON.stringify(t)); }
// extra: フレンド対戦のときの追加(startOnline の title・onCode・onCleanup・back と、friend: { uid, me })
function online(mode, initialCode = '', extra = {}) {
  if (!canEdit()) return;
  const team = myOnlineFighters();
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
  const params = { mode, options: {
    audio, initialCode, team,
    turn: loadTurn,
    getSettings: () => settings,
    onSettings: updateSettings,
    onMatchStart: () => beginMatch(team.map(f => f.charId), 'online'),   // 前の印が残っていれば先に負けにする
    onMatchEnd: (state, side, { surrendered } = {}) => settle(team.map(f => f.charId), state, side, 1, 'online', surrendered),
    onMatchVoid: () => { if (mineStillPending()) setSave(clearMatch(save)); liveId = ''; },   // どちらの負けとも言えない切断: 記録しない
    ...friendMatch(extra.friend),
    ...extra,
  } };
  nav.go('lobby', params);
  return params.session;
}

// ---- フレンド(2026-12-14) ----
// フレンドとの対戦は石・Lv が変わらず、勝敗の記録だけ。リアルタイムは部屋を作った側(A)が記録を書く
function friendMatch(friend) {
  if (!friend) return {};
  return {
    onMatchStart: () => {},
    onMatchVoid: () => {},
    onMatchEnd: (state, side, { hello, surrendered } = {}) => {
      // ホスト: 部屋に入ってきたのが申し込んだフレンド本人のときだけ記録する(部屋コードを当てた別の人なら記録しない)
      if (side === 'A' && hello?.uid !== friend.uid) return '申し込んだ相手と違う人が入ったので、記録しませんでした';
      const note = settleFriend(state, side, 'friendRt', surrendered);
      if (side !== 'A') return note;
      addResult(pairId(friend.me, friend.uid), { mode: 'rt', winner: winnerUid(state.winner, { A: friend.me, B: friend.uid }) })
        .catch(() => {});
      return note;
    },
  };
}
const teamFirst = () => { if (nav.current().id !== 'friends') nav.go('friends'); $('fr-msg').textContent = '先に「編成」で3人選んでください'; };
const friends = createFriends({
  onBack: nav.back,
  onArena: (online, count) => {
    setBadge('arena-friends-badge', count);
    const status = $('arena-friends').querySelector('small');
    status.replaceChildren();
    if (!online) return;
    const icons = online.map(f => f.pub.icon).filter(id => typeof id === 'string' && Object.hasOwn(CHARACTERS, id) && !CHARACTERS[id].hidden);
    status.append(...faces(icons.slice(0, 3)), `オンライン ${online.length}人`);
  },
  onRequests: n => { for (const b of [$('friends-badge'), $('menu-friends-badge')]) { b.hidden = !n; b.textContent = String(n); } },
  getSave, setSave, audio, storage,
  nameLocked: () => cloud.nameLocked(),
  onBeforeSwitch: () => cloud.stop(),
  onSwitchFailed: () => cloud.resumeIfSame(),   // 切り替える前に送るのをやめる(前のアカウントのセーブを切り替えた先に書かないように)
  onSwitched: () => location.reload(),   // Google で別のアカウントに切り替えた: 開き直して、そのアカウントのセーブを読む
  canPopup: () => onTabScreen() || !$('friends').hidden,
  onRealtime: f => {
    if (!myFighters()) { teamFirst(); return; }
    let inviteId = null, unwatch = null, timer = null, done = false;
    const lobby = online('host', '', {
      friend: f, title: `${f.name}さんに申し込み中`,
      onCode: async code => {
        try {
          inviteId = await sendInvite({ to: f.uid, room: code, turn: loadTurn() });
          if (done) { dropInvite(inviteId); return; }
          unwatch = await watchInvite(inviteId, inv => {
            if (inv?.state === 'no') lobby?.status(`${f.name}さんに断られました`);
            else if (inv?.state === 'ok') { clearTimeout(timer); lobby?.status('接続しています…'); }
          });
          timer = setTimeout(() => lobby?.status('返事がありません'), INVITE_MS);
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
  onTeamBattle: f => {
    const mine = myOnlineFighters();
    if (!mine) { teamFirst(); return; }
    const record = surrendered => st => {
      addResult(pairId(f.me, f.uid), { mode: 'team', winner: winnerUid(st.winner, { A: f.me, B: f.uid }) }).catch(() => {});
      return settleFriend(st, 'A', 'friendTeam', surrendered);
    };
    runCpuBattle({ state: createBattle(mine, f.defense.fighters), smart: 1, leaveLabel: 'フレンドにもどる', onEnd: record(false), onSurrender: record(true) });
  },
});
// サーバーのルールを入れて2人で通しの確認が済むまで、フレンドのボタンは出さない(2026-12-14)
const FRIENDS_READY = true;
$('btn-friends').hidden = !FRIENDS_READY;
$('btn-friends-menu').hidden = !FRIENDS_READY;
tapGo('btn-friends-menu', () => { if (canEdit()) nav.go('friends'); });
$('arena-friends').hidden = !FRIENDS_READY;
tapGo('btn-friends', () => { if (canEdit()) nav.go('friends'); });

bindData(ctx);

// 招待リンクで開かれたとき: 通信設定を保存し、アドレス欄から鍵を消してから参加画面へ
function openInvite() {
  const inv = parseInvite(location.hash);
  // 通信設定は、まだ何も入れていない人だけ保存する(知らない人のリンクで、自分の設定を書き換えられないように)
  if (inv.app && inv.key && !loadTurn().key) saveTurn({ app: inv.app, key: inv.key });
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  // 対戦中や部屋の画面にいるときは割り込まない
  if (inv.room && onTabScreen()) online('join', inv.room);
}

bindSettings(ctx);

$('btn-profile').addEventListener('click', () => nav.go('profile'));
tapGo('home-profile', () => nav.go('profile'));
function renderHomeProfile() { $('home-profile').replaceChildren(profileBadge(save.profile, rankOf(save.playerExp).rank, titleText(save))); }

// 持ち物(2026-12-14): 石・飴・聖晶と、キャラごとの覚醒石
$('btn-items').addEventListener('click', () => nav.go('items'));
$('btn-rules').addEventListener('click', () => nav.go('rules'));
tapGo('btn-news', () => { nav.go('news'); });
$('btn-news-menu').addEventListener('click', () => nav.go('news'));
drawNewsBadge(ctx);
$('btn-credits').addEventListener('click', () => nav.go('credits'));

for (const b of document.querySelectorAll('.screen .back')) b.addEventListener('click', nav.back);

// ゲームに入る: アカウントの連携とセーブの同期が済んでから(2026-12-16 セーブのクラウド化)
function enterGame() {
  if (blockedNow) return;
  $('sync-spinner').hidden = true;
  // 同じデータなら閲覧中の画面を維持。プロフィールは認証後の名前ロックを反映する。
  if (!preview || cloudDiffers || !$('account').hidden || !$('profile').hidden) nav.tab('home');
  syncing = false;
  // タップ後のホームを隠さず、未読はバッジで知らせる。
  // 初めての人には開かず、今までの分を読んだことにする(前からの変更の話は、初めての人には分からないので)
  drawNewsBadge(ctx, firstRun);
  // 前回の対戦が途中で終わっていたら負けにする(途中切断は負け)
  {
    const p = settleStale(save);
    if (p.note && setSave(p.save).ok) renderHomeTeam(p.note);
  }
  if (FRIENDS_READY) friends.init();
  // 招待リンクは、ホーム画面を出して前回の対戦を片付けた後で開く(先に開くと、ホームが部屋の画面を隠してしまう)
  openInvite();
  window.addEventListener('hashchange', openInvite);
}
$('boot-title').onclick = () => {
  if (!unlocked) { audio.unlock(); unlocked = true; }
  audio.playBgm('bgm-home');
  $('boot-title').remove();
  $('app').inert = false;
};
if (preview) {
  $('sync-spinner').hidden = false;
  nav.tab('home');
}
cloud.start(preview);
// 圏外でも絵や画面を出すため(2026-12-18)。
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
