import { setTeamWarning } from './home-team.js';
import { CHARACTERS } from '../data/characters.js';
import { TOWER } from '../data/tower.js';
import { rankOf } from '../game/profile.js';
import { profileBadge } from './profile-screen.js';
import { EVENTS } from '../data/events.js';
import { fmtLeft } from './event-screen.js';
import { missionStatus, eventState } from '../game/event.js';
import { titleText, hasVoice } from '../game/shop.js';
import { portrait } from './portrait.js';
import { icon } from './icons.js';
import { homeLinesOf, homeCharId, pickLine, homeVoiceCue } from '../game/home.js';
import { activeTeam, activeSlot } from '../game/teams.js';
import { readText } from '../game/prefs.js';
import { $, el } from './dom.js';

export function bindEntrances(ctx) {
  const { nav, audio, canEdit, getSave, myTotal } = ctx;
  // ---- ホームのキャラとセリフ(2026-12-15 UI 大改善) ----
  // 開くたびにキャラを決め(プロフィールのアイコン → 無ければランダム)、絵を押すと次のセリフと声(声のファイルが無ければ文字だけ)
  let homeChar = null, homeLine = -1;
  function sayHome(voice) {
    const friend = CHARACTERS[homeChar].friend, lines = homeLinesOf(friend, hasVoice(getSave(), friend));   // 追加ボイスを持っていればセリフが増える
    if (!lines.length) { $('home-bubble').hidden = true; return; }
    homeLine = pickLine(lines.length, homeLine);
    $('home-bubble').hidden = false;
    $('home-speaker').textContent = CHARACTERS[homeChar].name;
    $('home-line').textContent = lines[homeLine];
    $('home-bubble').classList.remove('pop'); void $('home-bubble').offsetWidth; $('home-bubble').classList.add('pop');
    if (voice) { audio.playSe('se-tap'); audio.playVoice(friend, homeVoiceCue(homeLine)); }   // 声のファイルがまだ無くても、押した音は鳴る
  }
  function renderHomeChar() {
    homeChar = homeCharId(getSave());
    homeLine = -1;
    $('home-stage').replaceChildren(portrait({ ...CHARACTERS[homeChar], charId: homeChar }, 'bust'));
    sayHome(false);
  }
  $('home-stage').addEventListener('click', () => sayHome(true));
  $('home-stage').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sayHome(true); } });
  // 押したら効果音を鳴らして f(画面を出した直後の押し間違いは main.js の blockEarlyClicks が捨てる)
  const tapGo = (id, f) => $(id).addEventListener('click', () => { audio.playSe('se-tap'); f(); });
  tapGo('home-event', () => { nav.go('event'); });
  tapGo('btn-home-teams', () => { nav.go('teams'); });

  tapGo('btn-shop', () => nav.tab('shop'));
  tapGo('btn-home-menu', () => nav.go('menu'));
  for (const b of document.querySelectorAll('#home [data-icon], #btn-news, #btn-home-menu')) b.prepend(icon(b.dataset.icon));

  // ホームに「使う編成」を出す
  function renderHomeTeam(warn = '') {
    const ids = activeTeam(getSave());
    const box = $('home-team');
    setTeamWarning(box, warn);
    if (!warn && !ids) {
      for (let i = 0; i < 3; i++) box.append(el('span', 'portrait empty-slot'));
      box.append('未編成');
    } else if (!warn) {
      box.replaceChildren(...ids.map(id => portrait({ ...CHARACTERS[id], charId: id }, 'bust')));
      const total = el('span', 'home-total', '編成 ' + (activeSlot(getSave()) + 1));
      total.append(el('b', null, myTotal().toLocaleString('ja-JP')));
      box.append(total);
    }
    drawEventBadge();
  }

  function setBadge(id, count) {
    const badge = $(id);
    badge.hidden = !count;
    badge.textContent = String(count);
  }
  function faces(ids) {
    return ids.map(charId => portrait({ ...CHARACTERS[charId], charId }, 'face'));
  }
  function showTeam(card) {
    const ids = activeTeam(getSave());
    const status = card.querySelector('small');
    status.replaceChildren(el('span', 'a-total', ids ? `合計戦闘力 ${myTotal()}` : '編成なし'));   // 数字だけが次の行へ落ちないように1かたまりにする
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
    setBadge('arena-event-badge', e ? missionStatus(getSave(), ev).filter(m => m.done && !m.claimed).length : 0);
    if (!ev) {
      status.textContent = '開催なし';
      return;
    }
    const label = !e ? '開催予定' : e.phase === 'open' ? '開催中' : '交換所';
    const time = e ? fmtLeft(e.ends - Date.now()) : new Date(ev.start).toLocaleString('ja-JP', {
      month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo',
    });
    status.textContent = e?.phase === 'open' ? time : label + ' ' + time;
    banner.replaceChildren(el('span', 'ev-name', ev.name), el('small', null, ''));
    banner.lastChild.append(el('span', 'event-tag', label), time);   // 名前は1行に(2026-12-31)
    banner.style.setProperty('--art', art);
  }
  drawEventBadge();
  // ホーム・バトルの画面を出している間は1分ごとに描き直す(残り時間を進め、終わったら表示を変える)。止める関数を返す
  function watchEvent() {
    const timer = setInterval(drawEventBadge, 60 * 1000);
    return () => clearInterval(timer);
  }

  tapGo('up-roster', () => { nav.go('roster'); });
  tapGo('up-teams', () => { nav.go('teams'); });
  tapGo('up-stones', () => { nav.go('stones'); });

  function drawArena() {
    showTeam($('arena-cpu'));
    const best = getSave().tower?.best ?? 0;
    $('arena-tower').querySelector('small').textContent = best >= TOWER.floors ? '踏破' : `${best + 1}階`;
    ctx.friends.refreshShown();
    const tour = readText(ctx.storage, 'cb-tour');   // 入っている大会(tournament-screen.js)
    $('arena-tour').querySelector('small').textContent = tour ? `参加中 ${tour}` : '';
    drawEventBadge();
  }
  tapGo('arena-tower', () => nav.go('tower'));
  tapGo('arena-cpu', () => nav.go('practice'));
  tapGo('arena-friends', () => { if (canEdit()) nav.go('friends'); });
  tapGo('arena-event', () => { nav.go('event'); });
  tapGo('arena-tour', () => { if (canEdit()) nav.go('tournament'); });

  tapGo('btn-friends-menu', () => { if (canEdit()) nav.go('friends'); });
  tapGo('btn-friends', () => { if (canEdit()) nav.go('friends'); });

  $('btn-profile').addEventListener('click', () => nav.go('profile'));
  tapGo('home-profile', () => nav.go('profile'));
  function renderHomeProfile() { $('home-profile').replaceChildren(profileBadge(getSave().profile, rankOf(getSave().playerExp).rank, titleText(getSave()))); }

  // 持ち物(2026-12-14): 石・飴・聖晶と、キャラごとの覚醒石
  $('btn-items').addEventListener('click', () => nav.go('items'));
  $('btn-rules').addEventListener('click', () => nav.go('rules'));
  tapGo('btn-news', () => { nav.go('news'); });
  $('btn-news-menu').addEventListener('click', () => nav.go('news'));
  $('btn-feedback').addEventListener('click', () => nav.go('feedback'));
  tapGo('btn-home-feedback', () => nav.go('feedback'));
  $('btn-credits').addEventListener('click', () => nav.go('credits'));

  function onArena(online, count) {
    setBadge('arena-friends-badge', count);
    const status = $('arena-friends').querySelector('small');
    status.replaceChildren();
    if (!online) return;
    const icons = online.map(f => f.pub.icon).filter(id => typeof id === 'string' && Object.hasOwn(CHARACTERS, id) && !CHARACTERS[id].hidden);
    status.append(...faces(icons.slice(0, 3)), `オンライン ${online.length}人`);
  }
  const onRequests = n => { for (const b of [$('friends-badge'), $('menu-friends-badge')]) { b.hidden = !n; b.textContent = String(n); } };
  return { renderHomeChar, renderHomeProfile, renderHomeTeam, drawArena, showTeam, onArena, onRequests, watchEvent };
}
