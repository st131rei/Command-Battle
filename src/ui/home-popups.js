import { nextIntro, markIntroSeen } from '../data/intros.js';
import { isDevSite } from '../net/firebase-config.js';
import { playIntro } from './fx/intro.js';
import { CHARACTERS, displayName } from '../data/characters.js';
import { claimGifts, pendingGifts, nextCelebration, markGiftSeen } from '../game/gifts.js';
import { itemsText } from '../game/tickets.js';
import { SAVE_VERSION } from '../game/save.js';
import { LOGIN_BONUS } from '../data/login-bonus.js';
import { dayKey, loginBonusToday, claimLoginBonus } from '../game/login-bonus.js';
import { portrait } from './portrait.js';
import { icon } from './icons.js';
import { toast, openModal, hasModal, onModalsClosed } from './modal.js';
import { $, el, amounts } from './dom.js';

// ホームで出すポップアップ: 誕生日のお祝い・ログインボーナス・招待リンク、とプレゼントBOX(main.js から分けた)
// ready(): ゲームに入った後か(同期中・タイトル画面では出さない)。openInvite: 招待リンクの部屋を開く
export function createHomePopups({ audio, getSave, setSave, canEdit, drawWallet, ready, openInvite, goGacha }) {
  let introController;
  // dev で ?intro を付けて開いたら、見たことがあっても1回だけ登場ムービーを流す(確かめる用)
  let introAgain = typeof location !== 'undefined' && isDevSite(location.hostname) && new URLSearchParams(location.search).has('intro');
  let invitePending = false;
  // ログインボーナス: 受け取った日(受け取るまでは出す)。受け取らずに閉じたら、次にホームを出すまで出さない
  let bonusShownOn = '', bonusSkipped = false;
  // 誕生日のお祝いを閉じたあとの「プレゼントが届きました」(画面を移って閉じたときも、ホームに戻ったら出す)
  let afterParty = null;
  const editable = () => canEdit() && getSave().v <= SAVE_VERSION;

  function drawGifts() {
    const count = pendingGifts(getSave()).length;
    $('gift-badge').hidden = !count;
    $('gift-badge').textContent = String(count);
  }

  function refreshGifts() {
    drawGifts();
    queueMicrotask(check);
  }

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
      if (!editable()) return false;   // 同期中などで受け取れないときは閉じない
      const now = Date.now();
      const result = claimLoginBonus(getSave(), now);
      if (!result) return;
      if (!setSave(result.save, true).ok) return false;
      bonusShownOn = dayKey(now);
      drawWallet();
      toast(bonusAmounts(result.reward).join('、') + ' を受け取りました');
    }
    openModal({ title: 'ログインボーナス', body, actions: [{ label: '受け取る', primary: true, onClick: receive }],
      onClose: () => { bonusSkipped = true; } });
  }

  function celebrate(gift) {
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
    openModal({ title, body, celebration: true, onClose: () => { afterParty = after; } });
  }

  // ホームが出ていて、ほかのポップアップが無いときに、出すものを1つだけ出す
  function check() {
    if (introController || !ready() || hasModal()) return;
    drawGifts();
    if (afterParty && !$('home').hidden) {
      const body = afterParty;
      afterParty = null;
      openModal({ title: 'プレゼントが届きました', body, actions: [{ label: '閉じる', primary: true }] });
      return;
    }
    const save = getSave();
    const gift = nextCelebration(save);
    if (gift && !$('home').hidden && editable()) {
      if (!setSave(markGiftSeen(save, gift.id), true).ok) return;
      celebrate(gift);
      return;
    }
    const now = Date.now();
    const intro = nextIntro(save, now, introAgain);
    if (intro && !$('home').hidden && editable()) {
      if (!setSave(markIntroSeen(save, intro.id), true).ok) return;
      introAgain = false;
      introController = new AbortController();
      playIntro(intro, audio, introController.signal).then(bannerId => {
        introController = null;
        if (bannerId) goGacha(bannerId);
        else check();
      });
      return;
    }
    if (!$('home').hidden && editable() && !bonusSkipped && bonusShownOn !== dayKey(now)) {
      const today = loginBonusToday(save, now);
      if (today) {
        showLoginBonus(today);
        return;
      }
    }
    if (invitePending) {
      invitePending = false;
      openInvite();
    }
  }
  onModalsClosed(check);

  function openBox() {
    const save = getSave();
    const gifts = pendingGifts(save);
    const body = el('div');
    const disabled = !editable();
    function receive(items) {
      if (!editable()) return false;
      const result = claimGifts(getSave(), items.map(g => g.id));
      if (!result.received.length || !setSave(result.save, true).ok) return false;
      box.close();
      drawGifts();
      if (pendingGifts(getSave()).length) openBox();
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
  }

  return {
    cancelIntro() { introController?.abort(); },
    check, refreshGifts, drawGifts, openBox,
    // ホームを出した: 受け取らずに閉じたログインボーナスも、もう一度出す
    shown() { bonusSkipped = false; check(); },
    // 招待リンクは、ホームを出して前回の対戦を片付けた後で開く
    inviteLater() { invitePending = true; check(); },
  };
}
