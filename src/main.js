import { refreshHomeTeam, setTeamWarning } from './ui/home-team.js';
import { createBattle } from './battle/state.js';
import { CHARACTERS } from './data/characters.js';
import { createSession, submit, tick, remainingMs, restartTimer } from './battle/session.js';
import { mountBattle } from './ui/battle-screen.js';
import { mountAmbient } from './ui/ambient.js';
import { createAudio, loadSettings, saveSettings } from './ui/audio.js';
import { startOnline } from './ui/lobby.js';
import { parseInvite } from './net/protocol.js';
import { loadSync, canPreviewHome, canChangeSave } from './game/sync.js';
import { loadSave, writeSave, exportSave, importSave, ownedIds, SAVE_KEY, newerSaved } from './game/save.js';
import { TOWER } from './data/tower.js';
import { openTower } from './ui/tower-screen.js';
import { buildTowerTeam, finishTowerMatch, towerProblem } from './game/tower.js';
import { settleBattle, startMatch, settlePending, clearMatch, matchLive } from './game/outcome.js';
import { cpuCommands } from './battle/ai.js';
import { CPU_MAX, cpuLevel, buildCpuTeam } from './game/cpu.js';
import { cpuWord, practiceLevel, practiceStoneMult, unlocksHard } from './game/practice.js';
import { byPower, powerOfStats } from './game/power.js';
import { rulebook } from './ui/rulebook.js';
import { NEWS as ALL_NEWS, NEWS_CATS, newsOf, unreadCount } from './game/news.js';
import { recordBattle, resultOf, rankText, rankOf } from './game/profile.js';
import { openProfile, profileBadge } from './ui/profile-screen.js';
import { createFriends } from './ui/friends-screen.js';
import { createCloud } from './ui/account-screen.js';
import { addResult, sendInvite, watchInvite, dropInvite } from './net/firebase.js';
import { pairId, winnerUid, INVITE_MS } from './game/friends.js';
import { HARD_RULES, hardRule } from './game/hard.js';
import { aliveUnits } from './battle/state.js';
import { openGacha } from './ui/gacha-screen.js';
import { openRoster } from './ui/roster-screen.js';
import { openDeep } from './ui/deep-screen.js';
import { openStones } from './ui/stones-screen.js';
import { openShop } from './ui/shop-screen.js';
import { EVENTS } from './data/events.js';
import { fmtLeft, drawEvent as drawEventScreen, exchangeTab } from './ui/event-screen.js';
import { missionStatus, eventState, evSave, bossFighter, bossHpLeft, settleAttempt } from './game/event.js';
import { cosmeticStyle, cosmeticsOf, titleText, hasVoice, costumeOf } from './game/shop.js';
import { COSMETICS } from './data/cosmetics.js';
import { openTeams } from './ui/team-screen.js';
import { portrait, setCostumeSource } from './ui/portrait.js';
import { icon, awakenStone } from './ui/icons.js';
import { openModal, closeModals } from './ui/modal.js';
import { onLongPress, showCharDetail } from './ui/char-detail.js';
import { homeLinesOf, homeCharId, pickLine, homeVoiceCue } from './game/home.js';
import { activeTeam, activeSlot, fightersOf, onlineFightersOf, randomTeam } from './game/teams.js';
import { $, el, amounts, coin } from './ui/dom.js';
import { readText, writeText } from './game/prefs.js';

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
let warnedNewer = false;
const preview = canPreviewHome(!firstRun, loadSync(storage));
let syncing = true;
const canEdit = () => canChangeSave(syncing, blockedNow);
function setSave(next) {
  if (!canEdit()) return false;
  const prev = save;
  save = next;
  drawWallet();
  cloud.changed(prev, next);   // クラウドへ送る(2026-12-16)
  if (writeSave(storage, save) || warnedNewer || !newerSaved(storage)) return;
  // 新しい版のページで保存されている: この古いページで遊んだ分は保存されないので、読み込み直してもらう
  warnedNewer = true;
  alert('新しい版のゲームでデータが保存されています。ページを読み込み直します');
  location.reload();
}
// クラウドから読み込んだセーブに置き換える(送り返さない)。2026-12-16 セーブのクラウド化
let cloudDiffers = false;
function replaceSave(next) {
  if (syncing) cloudDiffers = JSON.stringify(save) !== JSON.stringify(next);
  save = next;
  writeSave(storage, save);
  drawWallet();
}
let blockedNow = false;   // 別の端末で開かれて止まっている
// アカウントとクラウドのセーブ(2026-12-16)。起動の最後に cloud.start() で、連携と同期が済んでからゲームに入る
const cloud = createCloud({
  storage, getSave, replaceSave, show, audio,
  hasLocalSave: () => !firstRun,
  onEnter: () => enterGame(),
  onNameChange: () => { if (!$('home').hidden) renderHomeProfile(); },
  onBlock: () => { blockedNow = true; },
});
// 別のタブ(や別に開いたアプリ)で保存されたら、こちらも読み直す。古い内容で上書きしないため
window.addEventListener('storage', e => {
  if (e.key !== SAVE_KEY) return;
  save = loadSave(storage);
  // 開いている画面を読み直した内容で描き直す
  // ホームとバトルの入口は数と文字だけ直す(キャラを選び直したり、警告やポップアップを消したりしない)
  const open = [...TABS, ...Object.keys(TAB_OF)].find(t => !$(t).hidden);
  drawWallet();
  if (open === 'home') { renderHomeProfile(); refreshHomeTeam($('home-team'), renderHomeTeam); }
  else if ((open === 'roster' || open === 'stones' || open === 'shop') && view) view.refresh();
  else if (open && open !== 'arena' && open !== 'deep') openTab(open);
});

// ---- 画面とタブ ----
// 下のタブで切り替える画面。右上の ≡ はメニュー(設定・データ・クレジット)
// 2026-12-15 UI 大改善: 「対戦」「CPU戦」のタブを「バトル」(arena)にまとめた。CPU戦(practice)はバトルの中の画面で、タブと上の帯は出したまま
const TABS = ['home', 'gacha', 'upgrade', 'arena', 'shop'];   // 2026-12-15 段階②: キャラ・編成を「強化・編成」にまとめた。2026-12-19 イベントのタブをショップに(ユーザーの指示。イベントはホームの札から)
const TAB_OF = { tower: 'arena', practice: 'arena', roster: 'upgrade', teams: 'upgrade', stones: 'upgrade', deep: 'upgrade', event: 'home' };
const TITLES = { tower: '深層の塔', upgrade: '強化・編成', roster: 'キャラクター強化', teams: 'チーム編成', stones: '覚醒石変換', home: '', gacha: 'ガチャ', arena: 'バトル', event: 'イベント', practice: '通常戦', deep: '深層解放', shop: 'ショップ' };
const withTabs = id => TABS.includes(id) || Object.hasOwn(TAB_OF, id);
let eventFrom = 'home';
let lastTab = 'home';
const onTabScreen = () => TABS.some(t => !$(t).hidden) || Object.keys(TAB_OF).some(t => !$(t).hidden);
// 上の帯の数(星片・飴)。お金が動く所の後でも呼ぶ
function drawWallet() {
  $('topbar-stars').textContent = save.stones.toLocaleString('ja-JP');
  $('topbar-candy').textContent = save.candy.toLocaleString('ja-JP');
}
// 画面を出した時刻。出した直後の押し(2回押しの2回目)を、新しい画面のボタンが拾わないように
let shownAt = 0;
const justShown = () => Date.now() - shownAt < 350;
let arenaAmbient;
function show(id) {
  if (blockedNow && id !== 'account') return;   // 「別の端末で開かれています」の間は、ほかの画面に切り替えない(2026-12-16 レビュー)
  closeModals();
  for (const o of document.querySelectorAll('.cd-overlay')) o.remove();   // ガチャ詳細・キャラ詳細の重ね表示も閉じる
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  const tabbed = withTabs(id);
  if (tabbed) lastTab = id;   // 通常戦の画面からメニューを開いて閉じたら 通常戦に戻る
  shownAt = Date.now();
  $('app').classList.toggle('tabbed', tabbed);
  $('app').classList.toggle('neon', id !== 'battle');
  $('tabbar').hidden = !tabbed;
  $('topbar').hidden = !tabbed;
  $('topbar-title').textContent = TITLES[id] ?? '';
  setBack(null);   // 上の帯の戻る矢印は、開いた画面が出すときだけ
  if (id === 'event') setBack(() => { audio.playSe('se-tap'); openTab(eventFrom); });
  if (id === 'practice' || id === 'tower') setBack(() => { audio.playSe('se-tap'); show('arena'); });   // 通常戦はバトルの入口へ(画面の中の「もどる」はやめた。2026-12-16 レビュー)
  $('menu-btn').hidden = !tabbed || id === 'home';
  $('btn-news').hidden = $('btn-home-menu').hidden = id !== 'home';
  $('home-profile').hidden = id !== 'home';          // ホームだけ、上の帯の左にプロフィール
  drawWallet();
  const tab = TABS.includes(id) ? id : TAB_OF[id] ?? null;
  for (const b of $('tabbar').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === tab);
  if (id === 'menu') drawMenu();
  if (id === 'home') { renderHomeProfile(); renderHomeChar(); try { friends.countRequests(); } catch { /* 起動直後はまだ無い */ } }
  // 対戦の申し込みは、タブの画面とフレンドの画面でだけ出す(対戦中などに残らないように)
  if (!tabbed && id !== 'friends') { try { friends.hideInvite(); } catch { /* 起動直後はまだ無い */ } }
  if (id === 'home') renderHomeTeam();
  if (id === 'practice') renderPracticeTeam();
  if (id === 'tower') openTower({ getSave, setSave, audio, onChallenge: startTower,
    onTeams: () => { teamsFrom = 'tower'; openTab('teams'); } });
  if (id === 'arena') {
    drawArena();
    arenaAmbient ??= mountAmbient($('app'), {
      image: 'assets/ui/bg-arena.jpg', ratio: 1600 / 900,
      lights: [[7.5, 22, 4.2], [14.6, 30, 5.4], [24, 38, 3.7]],
      fog: true, motes: 20,
    });
  } else {
    arenaAmbient?.stop();
    arenaAmbient = null;
  }
  if (id === 'upgrade') drawUpgrade();
  if (id === 'event') drawEvent();
  // ショップの見た目(2026-12-16): ホームの背景・バトルのプレイマット。使っていなければ元の見た目
  if (id === 'home') $('home').style.background = cosmeticStyle(save, 'bg');
  if (id === 'battle') $('battle').style.background = cosmeticStyle(save, 'mat');
}
// 深層解放(2026-12-15): 高難度コンテンツ(深層の雫が手に入る)と一緒に公開するまで隠す
const DEEP_READY = true;   // dev だけ true(開発用サイトで見るため。main にマージするときは false に戻す)
// 深層解放・深層の塔のお知らせ(deep: true)は DEEP_READY のときだけ出す(本番で隠している機能を案内しないように)
const NEWS = ALL_NEWS.filter(n => DEEP_READY || !n.deep);
const toUpgrade = () => openTab('upgrade');
// 上の帯のタイトルの左の戻る矢印(2026-12-15)。fn が null なら隠す
// (押したときの処理はボタンに持たせる。show() がこの行より先に呼ばれても困らないように)
function setBack(fn) { const b = $('topbar-back'); b.onclick = fn || null; b.hidden = !fn; }
$('topbar-back').append(icon('back'));
function goDeep(charId) {
  const ctx = { canEdit, show, getSave, setSave, audio };
  openDeep({ ...ctx, charId, setBack, onBack: () => { view = openRoster({ ...ctx, onDeep: goDeep, start: charId, onBack: toUpgrade, setBack }); } });
}
let view = null;   // 開いている「キャラクター強化」「覚醒石変換」(別のタブで保存されたら描き直す)
function openTab(id) {
  // goGacha / goTeams: 空のときやガチャの後に、次の画面へ進むボタン用
  const ctx = { canEdit, show, getSave, setSave, audio, goGacha: () => openTab('gacha'), goTeams: () => { teamsFrom = 'upgrade'; openTab('teams'); }, needTeam: () => !activeTeam(save) };
  view = null;
  if (id === 'gacha') openGacha(ctx);
  else if (id === 'roster') view = openRoster({ ...ctx, onDeep: DEEP_READY ? goDeep : null, onBack: toUpgrade, setBack });
  else if (id === 'teams') { openTeams(ctx); setBack(() => { audio.playSe('se-tap'); openTab(teamsFrom); }); }
  else if (id === 'stones') view = openStones({ ...ctx, onBack: toUpgrade, setBack });
  else if (id === 'shop') {
    const ex = exchangeTab({ deepReady: DEEP_READY, getSave, setSave, audio });
    // 下のタブから開いたとき(shopFrom が null)は戻る矢印を出さない
    view = openShop({ ...ctx, setBack: shopFrom ? setBack : () => {}, onBack: () => openTab(shopFrom), tab: shopTab, extraTabs: ex ? [ex] : [] });
    shopTab = null;
  }
  else show(id);
}
$('menu-btn').append(icon('menu'));
document.querySelector('#menu .m-pic-news:not(.m-pic-friends)').append(icon('news'));
document.querySelector('#menu .m-pic-friends').append(icon('friends'));
for (const b of $('tabbar').querySelectorAll('button')) {
  b.prepend(icon(b.dataset.icon));
  b.addEventListener('click', () => { if (justShown()) return; audio.playSe('se-tap'); if (b.dataset.tab === 'shop') shopFrom = null; openTab(b.dataset.tab); });
}
// メニューを開く前の上の帯の戻る矢印。閉じたら、作り直さずに元の画面と矢印を出す
// (キャラの詳細・選びかけの編成・覚醒石のチェックが消えないように。2026-12-16 レビュー)
// セーブがメニューの間に変わったら(データの読み込み・別のタブ)、古い画面を出さずに作り直す
let menuBack = null, saveAtMenu = null;
$('menu-btn').addEventListener('click', () => { audio.playSe('se-tap'); menuBack = $('topbar-back').onclick; saveAtMenu = save; show('menu'); });
$('menu-close').addEventListener('click', () => {
  const back = menuBack; menuBack = null;
  if (back && lastTab !== 'practice' && save === saveAtMenu) { show(lastTab); setBack(back); }
  else openTab(lastTab);
});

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
tapGo('home-event', () => { eventFrom = 'home'; openTab('event'); });
tapGo('btn-home-teams', () => { teamsFrom = 'home'; openTab('teams'); });
// ショップ(2026-12-16): ホームとメニューから。もどるは、ホームか、メニューを開く前の画面へ
// (メニューへ戻すと、メニューの「閉じる」がまたショップを開いて行き来から抜けられない。2026-12-16 レビュー)
let shopFrom = 'home', shopTab = null;   // shopTab: 開くときに選んでおくタブ(イベントの交換所)
tapGo('btn-shop', () => { shopFrom = null; openTab('shop'); });
tapGo('btn-home-menu', () => { menuBack = null; show('menu'); });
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
  show('home');
  renderHomeTeam('別のタブで対戦中です。そちらを終えてから始めてください');
  return true;
}

function settle(ids, state, mySide, stoneMult = 1, mode = 'cpu', surrendered = false) {
  if (!mineStillPending()) { liveId = ''; return 'ほかのタブで記録済みのため、この対戦は記録しません'; }
  liveId = '';
  const r = settleBattle(save, { ids, winner: state.winner, mySide, alive: aliveUnits(state, mySide).length, stoneMult, mode, surrendered });
  setSave(r.save);
  return r.text;
}
// フレンド戦: 石は変わらず、勝敗とランク経験値だけ
function settleFriend(state, mySide, mode, surrendered = false) {
  const k = recordBattle(save, mode, resultOf(state.winner, mySide), { surrendered });
  setSave(k.save);
  return rankText(k);
}

function startTower(n) {
  if (!canEdit()) return;
  if (!DEEP_READY) return;
  if (busyElsewhere()) return;
  const ids = activeTeam(save);
  if (towerProblem(save, n, ids)) return show('tower');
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
    setSave(result.save);
    if (result.first) return `${n}階 初勝利！深層の雫 +${result.drops}・星片 +${result.stones}`;
    return won ? `${n}階 勝利` : st.winner === 'draw' ? '引き分け' : '負け';
  }
  runCpuBattle({ state, smart: 1, back: 'tower', leaveLabel: '塔にもどる',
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
    state, smart: lvl.smart, back: 'practice', leaveLabel: '通常戦にもどる', retry: startPractice,
    onEnd: st => {
      if (!owned) return '';
      let note = settle(mine.map(f => f.charId), st, 'A', practiceStoneMult(level, isHard, total));
      // CPU Lv7 以上に勝つと裏モードが出てくる
      if (unlocksHard(save, st.winner, level)) {
        setSave({ ...save, hardUnlocked: true });
        note += '。通常戦に「裏モード」が出現しました！';
      }
      return note;
    },
    onSurrender: st => (owned ? settle(mine.map(f => f.charId), st, 'A', 1, 'cpu', true) : ''),
  });
}

// CPU が B を動かすバトル(CPU戦・フレンドの編成との対戦)。onEnd(決着した state) と onSurrender(負けにした state) は結果画面の1行を返す
function runCpuBattle({ state, smart, back, onEnd, onSurrender, leaveLabel = 'もどる', retry = null, retryLabel, surrenderText, afterLeave = null }) {
  // 相手(CPU)は必殺技が撃てれば撃ち、それ以外は使える技からランダム
  const cpu = s => submit(s, 'B', cpuCommands(s.state, 'B', Math.random, { smart }), Date.now()).session;
  let session = cpu(createSession(state, Date.now()));
  let playing = false, note = '';
  show('battle');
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
    onLeave: leave,
    leaveLabel,
    onRetry: retry ? () => { leave(); retry(); } : null,
    ...(retryLabel ? { retryLabel } : {}),
    ...(surrenderText ? { surrenderText } : {}),
  });
  function leave() { clearInterval(loop); screen.destroy(); back === 'friends' ? openFriendsTab() : show(back); afterLeave?.(); audio.playBgm('bgm-home'); }
  const loop = setInterval(() => {
    if (playing) return;
    handle(tick(session, Date.now(), { A: screen.currentCommands() }));
    screen.setRemaining(remainingMs(session, Date.now()));
  }, 250);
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
$('practice-teams').addEventListener('click', () => { audio.playSe('se-tap'); teamsFrom = 'practice'; openTab('teams'); });

// メニューの札の絵: プロフィールは自分のアイコンのキャラ
function drawMenu() {
  const pic = (id, c) => $(id).querySelector('.m-pic').replaceChildren(...(c ? [portrait({ ...CHARACTERS[c], charId: c }, 'bust')] : []));
  const shown = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
  const owned = ownedIds(save).filter(id => !CHARACTERS[id].hidden);
  pic('btn-profile', save.profile.icon || owned[0] || shown[0]);
  // フレンドの札は、プロフィールの絵と見分けられるようにアイコン(2026-12-16 レビュー)
}
// 強化・編成の入口: 左にキャラ(手持ちからランダム)、右に「キャラクター強化」「チーム編成」の札と「覚醒石変換」
let upgradeSpeaker;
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
// イベント(2026-12-16): 強敵戦・ミッション・交換所。開催していなければ一言だけ
function drawEvent() {
  drawEventScreen({ getSave, setSave, audio, onChallenge: startRaid, onExchange: () => { shopFrom = 'event'; shopTab = 'exchange'; openTab('shop'); },
    canChallenge: () => (activeTeam(save) ? '' : '編成がありません。「強化・編成」でチームを組んでください') });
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
  if (!e || e.phase !== 'open' || e.ev.id !== ev.id) { show('event'); return; }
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
    setSave(r.save);
    return [`与えたダメージ ${damage.toLocaleString('ja-JP')}`, `${ev.medal.name} +${r.medals.total}${r.medals.bonusPct ? `(特効 +${r.medals.bonusPct}%)` : ''}`,
      ...(killed ? [`撃破！ 強敵が Lv${lv + 1} になった`] : []),
      ...(r.firstKill ? [`初撃破ボーナス ${ev.medal.name} +${r.firstKill.medals}${r.firstKill.stones ? `・星片 +${r.firstKill.stones}` : ''}`] : [])].join('・');
  };
  runCpuBattle({
    state, smart: 1, back: 'event', leaveLabel: 'イベントにもどる', retry: () => startRaid(ev), retryLabel: 'もう一度挑む',
    surrenderText: '挑戦をやめますか？ ここまでのダメージは強敵に残ります', afterLeave: drawEvent,
    onEnd: settleRaid, onSurrender: settleRaid,
  });
}
function drawUpgrade() {
  const shown = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
  const owned = ownedIds(save).filter(id => !CHARACTERS[id].hidden);
  const pool = owned.length ? owned : shown;
  upgradeSpeaker ??= pool[Math.floor(Math.random() * pool.length)];
  const put = (box, c) => box.replaceChildren(...(c ? [portrait({ ...CHARACTERS[c], charId: c }, 'bust')] : []));
  put($('upgrade-pic'), upgradeSpeaker);
  $('upgrade-speaker').textContent = CHARACTERS[upgradeSpeaker].name;
  const strongest = byPower(save).find(id => !CHARACTERS[id].hidden);
  put($('up-roster').querySelector('.a-pic'), strongest);
  $('up-roster').querySelector('small').textContent = `手持ち ${owned.length}人`;
  showTeam($('up-teams'));
}
tapGo('up-roster', () => { openTab('roster'); });
tapGo('up-teams', () => { teamsFrom = 'upgrade'; openTab('teams'); });
tapGo('up-stones', () => { openTab('stones'); });
let teamsFrom = 'upgrade';   // 編成の「もどる」で戻る所(ホーム・強化・編成・バトル・通常戦・ガチャ)
function drawArena() {
  showTeam($('arena-cpu'));
  const best = save.tower?.best ?? 0;
  $('arena-tower').querySelector('small').textContent = best >= TOWER.floors ? '踏破' : `${best + 1}階`;
  if (FRIENDS_READY) friends.refreshShown();
  drawEventBadge();
}
$('arena-tower').hidden = !DEEP_READY;
tapGo('arena-tower', () => { if (DEEP_READY) show('tower'); });
tapGo('arena-cpu', () => { show('practice'); });
tapGo('arena-friends', () => { friendsFrom = 'arena'; if (canEdit()) friends.open(); });
tapGo('arena-event', () => { eventFrom = 'arena'; openTab('event'); });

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
    openModal({ title: 'フレンド戦', body: p, actions: [{ label: '編成へ', primary: true, onClick: () => { teamsFrom = 'arena'; openTab('teams'); } }, { label: 'キャンセル' }] });
    return;
  }
  if (!team) {
    show('home');
    renderHomeTeam(initialCode
      ? `部屋 ${initialCode} に入るには、先に「編成」で3人選んでから、もう一度招待リンクを開いてください`
      : '対戦するには、先に「編成」で3人選んでください');
    return;
  }
  return startOnline(mode, {
    show, audio, initialCode, team,
    turn: loadTurn,
    getSettings: () => settings,
    onSettings: updateSettings,
    onMatchStart: () => beginMatch(team.map(f => f.charId), 'online'),   // 前の印が残っていれば先に負けにする
    onMatchEnd: (state, side, { surrendered } = {}) => settle(team.map(f => f.charId), state, side, 1, 'online', surrendered),
    onMatchVoid: () => { if (mineStillPending()) setSave(clearMatch(save)); liveId = ''; },   // どちらの負けとも言えない切断: 記録しない
    ...friendMatch(extra.friend),
    ...extra,
  });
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
const teamFirst = () => { friends.reopen(); $('fr-msg').textContent = '先に「編成」で3人選んでください'; };
let friendsFrom = 'home';
const friends = createFriends({
  onBack: () => show(friendsFrom),
  onArena: (online, count) => {
    setBadge('arena-friends-badge', count);
    const status = $('arena-friends').querySelector('small');
    status.replaceChildren();
    if (!online) return;
    const icons = online.map(f => f.pub.icon).filter(id => typeof id === 'string' && Object.hasOwn(CHARACTERS, id) && !CHARACTERS[id].hidden);
    status.append(...faces(icons.slice(0, 3)), `オンライン ${online.length}人`);
  },
  onRequests: n => { for (const b of [$('friends-badge'), $('menu-friends-badge')]) { b.hidden = !n; b.textContent = String(n); } },
  show, getSave, setSave, audio, storage,
  nameLocked: () => cloud.nameLocked(),
  onBeforeSwitch: () => cloud.stop(),
  onSwitchFailed: () => cloud.resumeIfSame(),   // 切り替える前に送るのをやめる(前のアカウントのセーブを切り替えた先に書かないように)
  onSwitched: () => location.reload(),   // Google で別のアカウントに切り替えた: 開き直して、そのアカウントのセーブを読む
  canPopup: () => onTabScreen() || !$('friends').hidden,
  onRealtime: f => {
    if (!myFighters()) { teamFirst(); return; }
    let inviteId = null, unwatch = null, timer = null, done = false;
    const lobby = online('host', '', {
      friend: f, back: openFriendsTab, title: `${f.name}さんに申し込み中`,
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
    online('join', inv.room, { friend: inv, back: openFriendsTab, title: `${inv.name}さんと対戦`, helloExtra: { uid: inv.me },
      turn: () => (inv.turn?.app && inv.turn?.key ? inv.turn : loadTurn()) });
  },
  onTeamBattle: f => {
    const mine = myOnlineFighters();
    if (!mine) { teamFirst(); return; }
    const record = surrendered => st => {
      addResult(pairId(f.me, f.uid), { mode: 'team', winner: winnerUid(st.winner, { A: f.me, B: f.uid }) }).catch(() => {});
      return settleFriend(st, 'A', 'friendTeam', surrendered);
    };
    runCpuBattle({ state: createBattle(mine, f.defense.fighters), smart: 1, back: 'friends', leaveLabel: 'フレンドにもどる', onEnd: record(false), onSurrender: record(true) });
  },
});
const openFriendsTab = () => friends.reopen();
// サーバーのルールを入れて2人で通しの確認が済むまで、フレンドのボタンは出さない(2026-12-14)
const FRIENDS_READY = true;
$('btn-friends').hidden = !FRIENDS_READY;
$('btn-friends-menu').hidden = !FRIENDS_READY;
tapGo('btn-friends-menu', () => { friendsFrom = 'menu'; if (canEdit()) friends.open(); });
$('arena-friends').hidden = !FRIENDS_READY;
tapGo('btn-friends', () => { friendsFrom = 'home'; if (canEdit()) friends.open(); });

// ---- データの書き出し・読み込み ----
$('btn-data').addEventListener('click', () => { $('data-text').value = ''; $('data-status').textContent = ''; show('data'); });
$('data-export').addEventListener('click', async () => {
  const box = $('data-text');
  box.value = exportSave(save);
  box.select();
  try { await navigator.clipboard.writeText(box.value); $('data-status').textContent = 'コピーしました'; }
  catch { $('data-status').textContent = '表示された文字をすべてコピーして保存してください'; }
});
const summary = s => `星片 ${s.stones}・手持ち ${ownedIds(s).length} 体・飴 ${s.candy} 個`;
// 置き換えは取り返しがつかないので、今と読み込む後の中身を並べたポップアップで確かめる(2026-12-16 レビュー)
// 名前は今のまま(名前とパスワードのログイン名と食い違わないように。2026-12-18 レビュー)
$('data-import').addEventListener('click', () => {
  if (!canEdit()) return;
  const r = importSave($('data-text').value);
  if (!r.ok) { $('data-status').textContent = '読み込めませんでした: ' + r.error; return; }
  const p = document.createElement('p');
  p.replaceChildren(...amounts(`今のデータ(${summary(save)})を、読み込むデータ(${summary(r.save)})に置き換えます。今のデータは消えます。`));
  openModal({ title: 'データを置き換える', body: p, actions: [
    { label: '置き換える', primary: true, onClick: () => { setSave({ ...r.save, profile: { ...r.save.profile, name: save.profile.name || r.save.profile.name } }); $('data-status').replaceChildren(...amounts(`読み込みました(${summary(r.save)})`)); } },
    { label: 'キャンセル' },
  ] });
});


// 招待リンクで開かれたとき: 通信設定を保存し、アドレス欄から鍵を消してから参加画面へ
function openInvite() {
  const inv = parseInvite(location.hash);
  // 通信設定は、まだ何も入れていない人だけ保存する(知らない人のリンクで、自分の設定を書き換えられないように)
  if (inv.app && inv.key && !loadTurn().key) saveTurn({ app: inv.app, key: inv.key });
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  // 対戦中や部屋の画面にいるときは割り込まない
  if (inv.room && onTabScreen()) online('join', inv.room);
}

// ---- 設定 ----
const VOLS = ['bgm', 'se', 'voice'];
function openSettings() {
  for (const k of VOLS) $(`vol-${k}`).value = Math.round(settings[k] * 100);
  $('opt-muted').checked = settings.muted;
  const t = loadTurn();
  $('turn-app').value = t.app;
  $('turn-key').value = t.key;
  show('settings');
}
for (const k of VOLS) {
  $(`vol-${k}`).addEventListener('input', e => updateSettings({ ...settings, [k]: Number(e.target.value) / 100 }));
  $(`vol-${k}`).addEventListener('change', () => { if (k === 'se') audio.playSe('se-tap'); });
}
$('opt-muted').addEventListener('change', e => updateSettings({ ...settings, muted: e.target.checked }));
$('btn-settings').addEventListener('click', openSettings);
$('btn-account').addEventListener('click', () => { audio.playSe('se-tap'); if (canEdit()) cloud.openAccount(); });
for (const id of ['turn-app', 'turn-key']) {
  $(id).addEventListener('change', () => saveTurn({ app: $('turn-app').value.trim(), key: $('turn-key').value.trim() }));
}

// ---- クレジット ----
// プロフィール(2026-12-14)。ID はフレンドコード
let profileFrom = 'menu';   // プロフィールの「もどる」で戻る所(ホームの上の帯から開いたらホーム)
const openMyProfile = from => { profileFrom = from; openProfile({ show, getSave, setSave, audio, code: () => friends.myCode(), nameLocked: () => cloud.nameLocked() }); };
$('btn-profile').addEventListener('click', () => openMyProfile('menu'));
tapGo('home-profile', () => { openMyProfile('home'); });
$('profile').querySelector('.back').addEventListener('click', () => show(profileFrom));
function renderHomeProfile() { $('home-profile').replaceChildren(profileBadge(save.profile, rankOf(save.playerExp).rank, titleText(save))); }

// 持ち物(2026-12-14): 石・飴・聖晶と、キャラごとの覚醒石
$('btn-items').addEventListener('click', () => {
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const item = (cls, name, n, note) => { const d = mk('div', 'it-item ' + cls); d.append(mk('span', 'it-name', name), ['stone', 'candy'].includes(cls) ? coin(name, n) : mk('b', null, n.toLocaleString('ja-JP')), mk('small', null, note)); return d; };
  const stones = save.awakenStones || {};
  $('it-main').replaceChildren(
    item('stone', '星片', save.stones, 'ガチャ'),
    item('candy', '飴', save.candy, 'Lv強化'),
    item('shard', '聖晶', save.shards || 0, '覚醒石と交換'),
    item('awk', '覚醒石(合計)', Object.values(stones).reduce((a, n) => a + n, 0), '覚醒・聖晶への変換'),
    item('look', '見た目', cosmeticsOf(save).owned.filter(id => Object.hasOwn(COSMETICS, id)).length, '称号・背景・プレイマット'));
  const ids = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden && (stones[id] || save.roster[id]))
    .sort((a, b) => (stones[b] || 0) - (stones[a] || 0) || CHARACTERS[a].name.localeCompare(CHARACTERS[b].name, 'ja'));
  $('it-list').replaceChildren(...(ids.length ? ids.map(id => {
    const c = CHARACTERS[id], row = mk('div', 'it-row' + (stones[id] ? '' : ' none'));
    row.append(awakenStone(id), mk('span', 'rk ' + c.rank.toLowerCase(), c.rank), mk('span', 'it-nm', c.name), mk('b', null, `${stones[id] || 0}個`));
    return row;
  }) : [mk('p', 'empty', '覚醒石がありません')]));
  show('items');
});
$('btn-rules').addEventListener('click', () => {
  const book = rulebook(), tabs = $('rb-tabs'), body = $('rb-body');
  const open = ch => {
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === ch.id);
    body.replaceChildren(...ch.blocks.flatMap(b => {
      const h = document.createElement('div'); h.className = 'gd-h'; h.textContent = b.h;
      return [h, ...b.p.map(t => { const p = document.createElement('p'); p.textContent = '・' + t; return p; })];
    }));
    body.scrollTop = 0;
  };
  tabs.replaceChildren(...book.map(ch => {
    const b = document.createElement('button'); b.textContent = ch.title; b.dataset.id = ch.id; b.onclick = () => open(ch); return b;
  }));
  open(book[0]);
  show('rules');
  fadeTabs(tabs);
});
// タブの列に続きがあるときだけ、下の端をぼかす(一番下まで来たら外す)
function fadeTabs(box) {
  const f = () => box.classList.toggle('more', box.scrollHeight - box.scrollTop - box.clientHeight > 2);
  box.onscroll = f; f();
}
// ---- お知らせ(更新履歴)。最後に開いたときの先頭の id を覚えて、新しいものに印を付ける ----
const NEWS_KEY = 'cb-news-seen';
const newsSeen = () => readText(storage, NEWS_KEY);
function drawNewsBadge() {
  const n = unreadCount(NEWS, newsSeen());
  for (const b of [$('news-badge'), $('menu-news-badge')]) { b.hidden = !n; b.textContent = String(n); }
}
let newsFrom = 'home';
function openNews(from) {
  newsFrom = from;
  const unread = unreadCount(NEWS, newsSeen());
  writeText(storage, NEWS_KEY, NEWS[0].id);   // 覚えられなくても読める
  drawNewsBadge();
  const tabs = $('news-tabs'), body = $('news-body'), cats = $('news-cats');
  const fresh = new Set(NEWS.slice(0, unread).map(n => n.id));
  const newMark = () => { const t = document.createElement('span'); t.className = 'nw-new'; t.textContent = 'new!!'; return t; };
  const tag = cat => { const t = document.createElement('span'); t.className = `nw-tag c-${cat}`; t.textContent = NEWS_CATS[cat]; return t; };
  const open = n => {
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.id === n.id);
    const h = document.createElement('div'); h.className = 'gd-h'; if (fresh.has(n.id)) h.append(newMark()); h.append(tag(n.cat), ` ${n.date.replace(/-/g, '/')}  ${n.title}`);
    body.replaceChildren(h, ...n.body.map(t => { const p = document.createElement('p'); p.textContent = '・' + t; return p; }));
    body.scrollTop = 0;
  };
  // 種類で絞る(すべて・新機能・開催情報・バグ修正・仕様変更)
  const pick = cat => {
    for (const b of cats.children) b.classList.toggle('on', b.dataset.cat === cat);
    const list = newsOf(NEWS, cat);
    tabs.replaceChildren(...list.map(n => {
      const b = document.createElement('button'); b.dataset.id = n.id; b.onclick = () => { audio.playSe('se-tap'); open(n); };
      // 1行目: new!!・種類・日付、2行目: 題(長ければ2行まで)
      const top = document.createElement('span'); top.className = 'nw-top';
      if (fresh.has(n.id)) { b.classList.add('new'); top.append(newMark()); }
      const date = document.createElement('small'); date.textContent = n.date.slice(5).replace('-', '/');
      top.append(tag(n.cat), date);
      const title = document.createElement('span'); title.className = 'nw-title'; title.textContent = n.title;
      b.append(top, title);
      return b;
    }));
    if (list.length) open(list[0]);
    else { const p = document.createElement('p'); p.className = 'nw-empty'; p.textContent = cat === 'event' ? '今、開催中のものはありません。' : 'この種類のお知らせはありません'; body.replaceChildren(p); }
  };
  cats.replaceChildren(...['all', ...Object.keys(NEWS_CATS)].map(cat => {
    const b = document.createElement('button'); b.dataset.cat = cat; b.textContent = cat === 'all' ? 'すべて' : NEWS_CATS[cat];
    if (newsOf(NEWS, cat).some(n => fresh.has(n.id))) b.classList.add('new');
    b.onclick = () => { audio.playSe('se-tap'); pick(cat); };
    return b;
  }));
  pick('all');
  show('news');
  fadeTabs(tabs);
}
tapGo('btn-news', () => { openNews('home'); });
$('btn-news-menu').addEventListener('click', () => openNews('menu'));
$('news').querySelector('.back').addEventListener('click', () => show(newsFrom));
drawNewsBadge();
$('btn-credits').addEventListener('click', async () => {
  show('credits');
  const box = $('credits-text');
  box.textContent = '読み込み中…';
  try {
    const r = await fetch('assets/credits.txt', { cache: 'no-cache' });
    box.textContent = r.ok ? await r.text() : 'なし';
  } catch { box.textContent = 'なし'; }
});

for (const b of document.querySelectorAll('.panel .back, #rules .back, #items .back')) b.addEventListener('click', () => show('menu'));

// ゲームに入る: アカウントの連携とセーブの同期が済んでから(2026-12-16 セーブのクラウド化)
function enterGame() {
  if (blockedNow) return;
  $('sync-spinner').hidden = true;
  // 同じデータなら閲覧中の画面を維持。プロフィールは認証後の名前ロックを反映する。
  if (!preview || cloudDiffers || !$('account').hidden || !$('profile').hidden) show('home');
  syncing = false;
  // タップ後のホームを隠さず、未読はバッジで知らせる。
  // 初めての人には開かず、今までの分を読んだことにする(前からの変更の話は、初めての人には分からないので)
  if (firstRun) { writeText(storage, NEWS_KEY, NEWS[0].id); drawNewsBadge(); }
  else drawNewsBadge();
  // 前回の対戦が途中で終わっていたら負けにする(途中切断は負け)
  {
    const p = settleStale(save);
    if (p.note) { setSave(p.save); renderHomeTeam(p.note); }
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
  show('home');
}
cloud.start(preview);
// 圏外でも絵や画面を出すため(2026-12-18)。
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
