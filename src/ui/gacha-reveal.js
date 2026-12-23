import { $, el } from './dom.js';
import { ssrShow } from './fx/ssr-show.js';

export const isSwipe = (dx, dy) => Math.hypot(dx, dy) >= 30;
export const isUpSwipe = (dx, dy) => isSwipe(dx, dy) && -dy >= Math.abs(dx);
// 縦持ちでは body を 90 度回して横画面にしている(css/base.css)。指の動きを画面の向きに直す
export const toScreen = (dx, dy, rotated) => rotated ? [dy, -dx] : [dx, dy];
export const isMatSwipe = (dx, dy) => isSwipe(dx, dy) && dy <= Math.abs(dx);
// SSRの上映時間はssrShowで待つ。ここは札に戻ってからの時間。
// 札がくるっと裏返る時間(css の gr-flip と合わせる)。動きを減らす設定でも見せる(ユーザーの指示)
export const FLIP_MS = 480;
// 一気にめくるときの次の札までの間。SR は光(350ms)を待つ
export const flipDelay = tier => tier === 'SR' ? 650 : 200;

export function startReveal({ box, results, plan, audio, makeCard, onAgain, onDone }) {
  const ov = $('gacha-result-ov'), skip = $('gacha-skip');
  const controller = new AbortController();
  const { signal } = controller;
  const deck = el('div', 'gr-deck');
  deck.tabIndex = 0;
  deck.setAttribute('role', 'button');
  deck.setAttribute('aria-label', '山札を上にスワイプまたはタップして配る');
  deck.innerHTML = `
    <strong>めくれ！</strong>
    <i class="gr-back"></i><i class="gr-back"></i><i class="gr-back"></i>
    <svg viewBox="0 0 48 60" aria-hidden="true">
      <path d="M17 17V3m-7 7 7-7 7 7" fill="none" stroke="#ffe79a" stroke-width="4"/>
      <path d="M14 39V22a4 4 0 0 1 8 0v10a4 4 0 0 1 8 0v2a4 4 0 0 1 8 1v2a4 4 0 0 1 8 1l-2 11-4 9H19L4 42q-3-8 5-6Z"
        fill="white" stroke="#172341" stroke-width="2"/>
    </svg>`;
  const faces = results.map(makeCard);
  const slots = faces.map((face, i) => {
    const slot = el('div', 'gr-slot');
    const turn = el('div', 'gr-turn');
    const back = el('div', 'gr-back' + (plan.cards[i].gold ? ' gold' : ''));
    face.style.animation = 'none';
    face.inert = true;
    turn.append(back, face);
    slot.append(turn);
    slot.setAttribute('role', 'button');
    slot.setAttribute('aria-label', (i + 1) + '枚目をめくる');
    return slot;
  });
  if (plan.pack) {   // ウルスラパック: 山札が虹色に光り、文字が変わる
    deck.classList.add('pack');
    deck.querySelector('strong').textContent = 'ウルスラパック！';
  }
  box.replaceChildren(deck);
  skip.hidden = false;
  ov.classList.add('revealing');
  audio?.playSe('se-gacha-deal');
  if (plan.roar) {
    audio?.playVoice('ogata', 'roar', { overlap: true });
    ov.classList.add('roaring');
  }

  let timer, stopped = false, phase = 'deck';
  const watch = new MutationObserver(() => {
    if (ov.hidden || $('gacha').hidden) stop();
  });
  for (const node of [ov, $('gacha')]) watch.observe(node, { attributeFilter: ['hidden'] });

  function cleanup() {
    clearTimeout(timer);
    controller.abort();
    skip.hidden = true;
    ov.classList.remove('revealing', 'roaring');
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    watch.disconnect();
    $('gacha-again').onclick = null;
    if (!signal.aborted) {
      cleanup();
      box.replaceChildren();
    }
    audio?.stopVoice?.();
  }
  function finish() {
    if (signal.aborted) return;
    cleanup();
    faces.forEach(face => { face.inert = false; });
    box.replaceChildren(...faces);
    $('gacha-again').onclick = onAgain;
    onDone();
  }
  function skipAll() {
    if (signal.aborted) return;
    audio?.stopVoice?.();
    finish();
  }

  function deal() {
    phase = 'dealing';
    deck.inert = true;
    deck.classList.add('dealing');
    box.append(...slots);
    const duration = 420, interval = 75;   // 札が1枚ずつ上へ飛ぶ見せ場(動きを減らす設定でも見せる)
    const x = deck.offsetLeft + deck.offsetWidth / 2;
    const y = deck.offsetTop + deck.offsetHeight / 2;
    audio?.playSe('se-deal-swish');
    slots.forEach((slot, i) => {
      const dx = x - slot.offsetLeft - slot.offsetWidth / 2;
      const dy = y - slot.offsetTop - slot.offsetHeight / 2;
      slot.style.setProperty('--from', `translate(${dx}px,${dy}px) scale(.78)`);
      slot.style.animation = `gr-deal ${duration}ms cubic-bezier(.2,.85,.3,1.12) ${interval * i}ms backwards`;
    });
    timer = setTimeout(() => {
      deck.remove();
      for (const slot of slots) slot.tabIndex = 0;
      phase = 'ready';
    }, duration + interval * (slots.length - 1));
  }

  async function next(i, all) {
    phase = 'flipping';
    const { tier } = plan.cards[i];
    const slot = slots[i];
    if (tier === 'SSR') {
      await ssrShow({ layer: $('app'), charId: results[i].charId, audio, signal });
      if (signal.aborted) return;
    }
    // SR は最初の350msで光を走らせ、残りの150msでめくる。
    if (tier === 'SR') { slot.classList.add('charged'); audio?.playSe('se-gacha-sr'); }
    slot.classList.add('open');
    audio?.playSe('se-card-flip');
    slot.removeAttribute('tabindex');
    slot.removeAttribute('role');
    slot.removeAttribute('aria-label');
    timer = setTimeout(() => {
      const remaining = slots.findIndex(s => !s.classList.contains('open'));
      if (remaining < 0) timer = setTimeout(finish, FLIP_MS);   // 最後の札が裏返りきってから
      else if (all) next(remaining, true);
      else phase = 'ready';
    }, flipDelay(tier));
  }

  let down, dragged = false;
  skip.addEventListener('click', skipAll, { signal });
  ov.addEventListener('pointerdown', e => {
    if (!e.isPrimary || skip.contains(e.target)) return;
    dragged = false;
    down = e;
  }, { signal });
  ov.addEventListener('pointercancel', () => { down = null; }, { signal });
  ov.addEventListener('pointerup', e => {
    if (down?.pointerId !== e.pointerId) return;
    const [dx, dy] = toScreen(e.clientX - down.clientX, e.clientY - down.clientY,
      matchMedia('(orientation: portrait)').matches);
    const fromDeck = deck.contains(down.target);
    down = null;
    dragged = isSwipe(dx, dy);
    if (phase === 'deck' && fromDeck && isUpSwipe(dx, dy)) deal();
    else if (phase === 'ready' && isMatSwipe(dx, dy)) {
      next(slots.findIndex(s => !s.classList.contains('open')), true);
    }
  }, { signal });
  function activate(e) {
    if (phase === 'deck' && deck.contains(e.target)) deal();
    else if (phase === 'ready') {
      const i = slots.indexOf(e.target.closest('.gr-slot:not(.open)'));
      if (i >= 0) next(i, false);
    }
  }
  box.addEventListener('click', e => {
    if (!dragged || !e.detail) activate(e);
  }, { signal });
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); }
  }, { signal });
  return stop;
}
