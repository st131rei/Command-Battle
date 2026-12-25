import './moved.js';   // 前の URL(GitHub Pages)なら引っ越しの案内だけ出して止める。必ず最初に読み込む
import { createSaveGateway } from './ui/save-gateway.js';
import { createNav } from './ui/nav.js';
import { createAudio, loadSettings, saveSettings } from './ui/audio.js';
import { createBootFlow, mountOpening, OPENING_ORDER, CUT_MS } from './ui/opening.js';
import { loadSync, canPreviewHome, canChangeSave } from './game/sync.js';
import { CHARACTERS, displayName } from './data/characters.js';
import { claimGifts, pendingGifts, nextCelebration, markGiftSeen } from './game/gifts.js';
import { itemsText } from './game/tickets.js';
import { sendRaid, challengeRaid, claimRankGifts } from './ui/raid-net.js';
import { EVENTS } from './data/events.js';
import { isDevSite } from './net/firebase-config.js';
// dev のサイトでは、まだ開始日の無いイベントを devStart から開く(本番では開かない。2026-12-25)
if (isDevSite(location.hostname)) for (const ev of EVENTS) if (ev.start == null && Number.isFinite(ev.devStart)) ev.start = ev.devStart;
import { loadSave, SAVE_VERSION, SAVE_KEY } from './game/save.js';
import { powerOfStats } from './game/power.js';
import { createFriends } from './ui/friends-screen.js';
import { createCloud } from './ui/account-screen.js';
import { costumeOf } from './game/shop.js';
import { portrait, setCostumeSource } from './ui/portrait.js';
import { icon } from './ui/icons.js';
import { toast, closeModals, openModal, hasModal, onModalsClosed } from './ui/modal.js';
import { activeTeam, fightersOf } from './game/teams.js';
import { LOGIN_BONUS } from './data/login-bonus.js';
import { dayKey, loginBonusToday, claimLoginBonus } from './game/login-bonus.js';
import { $, el, amounts } from './ui/dom.js';
import { createMatch } from './ui/match.js';
import { bindEntrances } from './ui/entrances.js';
import homeScreen from './ui/screens/home.js';
import upgradeScreen from './ui/screens/upgrade.js';
import gachaScreen from './ui/screens/gacha.js';
import arenaScreen from './ui/screens/arena.js';
import shopScreen from './ui/screens/shop.js';
import rosterScreen from './ui/screens/roster.js';
import deepScreen from './ui/screens/deep.js';
import teamsScreen from './ui/screens/teams.js';
import stonesScreen from './ui/screens/stones.js';
import practiceScreen, { bindPractice } from './ui/screens/practice.js';
import towerScreen from './ui/screens/tower.js';
import eventScreen from './ui/screens/event.js';
import menuScreen from './ui/screens/menu.js';
import profileScreen from './ui/screens/profile.js';
import newsScreen, { drawNewsBadge } from './ui/screens/news.js';
import friendsScreen from './ui/screens/friends.js';
import itemsScreen from './ui/screens/items.js';
import rulesScreen from './ui/screens/rules.js';
import settingsScreen, { bindSettings } from './ui/screens/settings.js';
import { createErrorLog } from './game/feedback.js';
import feedbackScreen from './ui/screens/feedback.js';
import creditsScreen from './ui/screens/credits.js';
import dataScreen, { bindData } from './ui/screens/data.js';
import accountScreen from './ui/screens/account.js';
import lobbyScreen from './ui/screens/lobby.js';
import battleScreen from './ui/screens/battle.js';

const errorLog = createErrorLog();
window.addEventListener('error', e => { if (e.message) errorLog.push(e.message); });
window.addEventListener('unhandledrejection', e => errorLog.push(String(e.reason?.message ?? e.reason)));

// 公開の直後は、ブラウザが古い index.html と新しいプログラムを混ぜて読むことがある。画面の部品が足りなければ1回だけ読み込み直す
if (!$('btn-feedback') || !$('topbar') || !$('arena') || !$('btn-friends-menu') || !$('deep') || !$('upgrade') || !$('event') || !$('account') || !$('tower') || !$('arena-tower') || !$('arena-event')) {
  let again = false;
  try { again = !sessionStorage.getItem('cb-reloaded'); if (again) sessionStorage.setItem('cb-reloaded', '1'); } catch { /* 読み込み直さない */ }
  if (again) location.reload();
  throw new Error('index.html が古い版です。読み込み直してください');
}
try { sessionStorage.removeItem('cb-reloaded'); } catch { /* 無視 */ }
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
  onAdopt: refreshGifts,
  onNameChange: () => { if (!$('home').hidden) ctx.renderHomeProfile(); },
  onBlock: () => { blockedNow = true; },
});
// 別のタブ(や別に開いたアプリ)で保存されたら、こちらも読み直す。古い内容で上書きしないため
window.addEventListener('storage', e => {
  if (onStorage(e)) refreshGifts();
});

// ---- 画面とタブ ----
const ctx = {
  errorLog,
  canEdit, getSave, setSave, audio,
  storage, cloud, get nav() { return nav; }, get friends() { return friends; },
  get deepReady() { return DEEP_READY; },
  get settings() { return settings; }, updateSettings,
  get liveTimer() { return match.liveTimer; }, get blocked() { return blockedNow; },
  onTabScreen, justShown,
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
  feedback: feedbackScreen,
  data: dataScreen,
  account: accountScreen,
  lobby: lobbyScreen,
  battle: battleScreen,
};
const nav = createNav({ screens, render, ctx, canNavigate: id => !blockedNow || id === 'account' });
function onTabScreen() { return screens[nav.current()?.id]?.tabbar; }
// 深層解放(2026-12-15): 高難度コンテンツ(深層の雫が手に入る)と一緒に公開するまで隠す
const DEEP_READY = true;   // 深層解放・深層の塔・交換所の雫を出す(2026-12-20 本番に公開。ユーザーの決定)
const FRIENDS_READY = true;
// 通常戦・塔・強敵戦に使うチーム。編成が無ければ null
const myFighters = () => { const ids = activeTeam(save); return ids ? fightersOf(save, ids) : null; };
const myTotal = () => (myFighters() || []).reduce((a, f) => a + powerOfStats(f.charId, f.stats, f.deep), 0);
ctx.myFighters = myFighters;
// みんなで倒すレイド: 挑戦のあと、ボスへのダメージをサーバーへ送る(2026-12-25)
ctx.onRaidDamage = ev => { sendRaid({ getSave, setSave, ev }).catch(() => {}); };
ctx.retryRaid = ev => challengeRaid({ getSave, startRaid: ctx.startRaid }, ev);
ctx.claimRankGifts = () => claimRankGifts({ getSave, setSave, canEdit, onGift: () => refreshGifts() });
const match = createMatch(ctx);
const { startPractice, startTower, startRaid, openCpuBattle, loadTurn, saveTurn, openInvite, settleStale } = match;
Object.assign(ctx, { myTotal, startPractice, startTower, startRaid, openCpuBattle, loadTurn, saveTurn });
// 上の帯の数(星片・飴)。お金が動く所の後でも呼ぶ
function drawWallet() {
  $('topbar-stars').textContent = save.stones.toLocaleString('ja-JP');
  $('topbar-candy').textContent = save.candy.toLocaleString('ja-JP');
}
// 画面を出した時刻。出した直後の押し(2回押しの2回目)を、新しい画面のボタンが拾わないように
let shownAt = 0;
function justShown() { return Date.now() - shownAt < 350; }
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
  if (id === 'home') queueMicrotask(checkHome);
}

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

// iPhone は最初のタップの後でないと音が出ない
let unlocked = false;
document.addEventListener('pointerdown', () => {
  // iPhone は着信やアプリの切り替えで音が止まり、自分では戻らない。止まっていたらタップのたびに戻す
  // 最初のタップが通常の画面の外(アカウントの画面など)だと曲が始まらなかったので、通常の画面でタップしたら毎回確かめる(鳴っていれば何もしない。2026-12-19)
  if (unlocked) { if (audio.suspended()) audio.unlock(); }
  else { unlocked = true; audio.unlock(); }
  if (!$('boot-title') && onTabScreen()) audio.playBgm('bgm-home');
}, { capture: true });

ctx.friendsReady = FRIENDS_READY;
ctx.practice = bindPractice(ctx);
Object.assign(ctx, bindEntrances(ctx));

const friends = createFriends({
  onBack: nav.back,
  onArena: ctx.onArena, onRequests: ctx.onRequests,
  getSave, setSave, audio, storage,
  nameLocked: () => cloud.nameLocked(),
  onBeforeSwitch: () => cloud.stop(),
  onSwitchFailed: () => cloud.resumeIfSame(),   // 切り替える前に送るのをやめる(前のアカウントのセーブを切り替えた先に書かないように)
  onSwitched: () => location.reload(),   // Google で別のアカウントに切り替えた: 開き直して、そのアカウントのセーブを読む
  canPopup: () => onTabScreen() || !$('friends').hidden,
  ...match.friendHandlers,
});
bindData(ctx);

bindSettings(ctx);
drawNewsBadge(ctx);
for (const b of document.querySelectorAll('.screen .back')) b.addEventListener('click', nav.back);

function drawGifts() {
  const count = pendingGifts(save).length;
  $('gift-badge').hidden = !count;
  $('gift-badge').textContent = String(count);
}

function refreshGifts() {
  drawGifts();
  queueMicrotask(checkHome);
}

let invitePending = false;
let bonusShownOn = '';
function bonusAmounts(reward) {
  const names = { stones: '星片', candy: '飴', shards: '聖晶' };
  return Object.entries(reward).map(([key, value]) => names[key] + ' ' + value);
}

function showLoginBonus(today) {
  const body = el('div', 'lb-days');
  LOGIN_BONUS.forEach((reward, i) => {
    const day = i + 1;
    const cell = el('div', 'lb-day');
    if (day < today.day) cell.classList.add('done');
    if (day === today.day) cell.classList.add('today');
    cell.append(el('strong', '', day + '日目'));
    for (const text of bonusAmounts(reward)) cell.append(...amounts(text));
    body.append(cell);
  });
  function receive() {
    if (!canEdit() || save.v > SAVE_VERSION) return;
    const result = claimLoginBonus(save, Date.now());
    if (!result) return;
    if (!setSave(result.save, true).ok) return false;
    drawWallet();
    toast(bonusAmounts(result.reward).join('、') + ' を受け取りました');
  }
  openModal({ title: 'ログインボーナス', body, actions: [{ label: '受け取る', primary: true, onClick: receive }] });
}

onModalsClosed(checkHome);
function checkHome() {
  if (syncing || $('boot-title') || hasModal()) return;
  drawGifts();
  const gift = nextCelebration(save);
  if (gift && !$('home').hidden && canEdit() && save.v <= SAVE_VERSION) {
    if (!setSave(markGiftSeen(save, gift.id), true).ok) return;
    const { title, after } = gift.celebrate;
    const body = el('div', 'party');
    const img = el('img');
    img.src = `assets/chars/${gift.char}.jpg`;
    img.alt = displayName(CHARACTERS[gift.char]);
    body.append(img);
    for (let i = 0; i < 58; i++) {
      const piece = el('i', i < 10 ? 'balloon' : 'confetti');
      piece.style.cssText = `--i:${i};--x:${i * 37 % 100}%;--delay:-${i * 43 % 100 / 100}s`;
      body.append(piece);
    }
    openModal({ title, body, celebration: true, onClose: () => {
      openModal({ title: 'プレゼントが届きました', body: after, actions: [{ label: '閉じる', primary: true }] });
    } });
    return;
  }
  const now = Date.now();
  if (!$('home').hidden && canEdit() && save.v <= SAVE_VERSION && bonusShownOn !== dayKey(now)) {
    const today = loginBonusToday(save, now);
    if (today) {
      bonusShownOn = dayKey(now);
      showLoginBonus(today);
      return;
    }
  }
  if (invitePending) {
    invitePending = false;
    openInvite();
  }
}

$('btn-gifts').onclick = function openBox() {
  const gifts = pendingGifts(save);
  const body = el('div');
  const disabled = !canEdit() || save.v > SAVE_VERSION;
  function receive(items) {
    if (!canEdit() || save.v > SAVE_VERSION) return false;
    const result = claimGifts(save, items.map(g => g.id));
    if (!result.received.length || !setSave(result.save, true).ok) return false;
    box.close();
    drawGifts();
    if (pendingGifts(save).length) openBox();
    toast(result.received.map(({ gift, stone }) => stone ? '覚醒石を1個受け取りました'
      : gift.char ? displayName(CHARACTERS[gift.char]) + 'を受け取りました' : itemsText(gift.items) + 'を受け取りました').join('　'));
  }
  if (!gifts.length) body.textContent = 'プレゼントはありません';
  for (const gift of gifts) {
    const ch = gift.char ? CHARACTERS[gift.char] : null;
    const row = el('div', 'gift-row');
    const info = el('div');
    // 品物のプレゼント(レイドの順位の報酬など。2026-12-25): 題と中身
    info.append(el('strong', null, ch ? displayName(ch) : gift.title), el('div', null, ch ? gift.text : itemsText(gift.items)));
    const button = el('button', 'n-btn primary', '受け取る');
    button.disabled = disabled;
    button.onclick = () => receive([gift]);
    row.append(ch ? portrait({ ...ch, charId: ch.id }) : (() => { const d = el('div', 'gift-item'); d.append(icon('gift')); return d; })(), info, button);
    body.append(row);
  }
  const actions = [{ label: '閉じる' }];
  if (gifts.length > 1) actions.push({ label: 'すべて受け取る', primary: true, disabled, onClick: () => receive(gifts) });
  const box = openModal({ title: 'プレゼントBOX', body, actions });
};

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
    if (p.note && setSave(p.save).ok) ctx.renderHomeTeam(p.note);
  }
  if (FRIENDS_READY) friends.init();
  // みんなで倒すレイドの順位の報酬(順位が決まったあと1回だけ BOX へ。2026-12-25)
  ctx.claimRankGifts();
  // 招待リンクは、ホーム画面を出して前回の対戦を片付けた後で開く(先に開くと、ホームが部屋の画面を隠してしまう)
  invitePending = true;
  checkHome();
  window.addEventListener('hashchange', () => { invitePending = true; checkHome(); });
}
let opening;
audio.preloadBgm('bgm-opening');
$('boot-title').onclick = createBootFlow({
  onOpen() {
    if (!unlocked) { audio.unlock(); unlocked = true; }
    audio.playBgm('bgm-opening');
    $('boot-title').classList.add('is-open');
    $('boot-hint').textContent = 'タップでスタート';
    opening = mountOpening($('boot-opening'), { order: OPENING_ORDER, cutMs: CUT_MS });
  },
  onStart() {
    opening.stop();
    audio.playBgm('bgm-home', { fadeMs: 1000 });
    $('boot-title').remove();
    $('app').inert = false;
    checkHome();
  },
}).tap;
if (preview) {
  $('sync-spinner').hidden = false;
  nav.tab('home');
}
cloud.start(preview);
// 圏外でも絵や画面を出すため(2026-12-18)。
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
