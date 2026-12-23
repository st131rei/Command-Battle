import { $, el } from './dom.js';
import { ssrShow } from './fx/ssr-show.js';

export const isSwipe = (dx, dy) => Math.hypot(dx, dy) >= 30;
// SSRの上映時間はssrShowで待つ。ここは札に戻ってからの時間。
export const flipDelay = tier => tier === 'SR' ? 500 : 150;

export function startReveal({ box, results, plan, audio, makeCard, onDone }) {
  const ov = $('gacha-result-ov'), skip = $('gacha-skip');
  const controller = new AbortController();
  const { signal } = controller;
  const single = results.length === 1;
  const faces = results.map(makeCard);
  const slots = faces.map((face, i) => {
    const slot = el('div', 'gr-slot');
    const turn = el('div', 'gr-turn');
    const back = el('div', 'gr-back' + (plan.cards[i].gold ? ' gold' : ''));
    face.style.animation = 'none';
    face.inert = true;
    turn.append(back, face);
    slot.append(turn);
    if (single || !i) {
      slot.tabIndex = 0;
      slot.setAttribute('role', 'button');
      slot.setAttribute('aria-label', single ? '札をめくる' : 'すべてめくる');
    }
    return slot;
  });
  box.replaceChildren(...slots);
  skip.hidden = false;
  ov.classList.add('revealing');
  audio?.playSe('se-gacha-deal');   // 札が配られる音

  let timer, started = false, stopped = false;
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
    if (!signal.aborted) {
      cleanup();
      box.replaceChildren();
    }
    if (started) audio?.stopVoice?.();
  }
  function finish() {
    if (signal.aborted) return;
    cleanup();
    faces.forEach(face => { face.inert = false; });
    box.replaceChildren(...faces);
    onDone();
  }
  function skipAll() {
    if (signal.aborted) return;
    if (started) audio?.stopVoice?.();
    finish();
  }

  async function next(i) {
    if (signal.aborted) return;
    if (i === slots.length) return finish();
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
    timer = setTimeout(() => next(i + 1), flipDelay(tier));
  }
  function begin() {
    if (started || signal.aborted) return;
    started = true;
    slots[0].removeAttribute('tabindex');
    slots[0].removeAttribute('role');
    slots[0].removeAttribute('aria-label');
    if (plan.roar) {
      audio?.playVoice('ogata', 'roar', { overlap: true });
      ov.classList.add('roaring');
    }
    next(0);
  }
  skip.addEventListener('click', skipAll, { signal });
  const target = single ? slots[0] : ov;
  target.addEventListener('click', e => { if (!skip.contains(e.target)) begin(); }, { signal });
  slots[0].addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); begin(); }
  }, { signal });
  if (!single) {
    let down;
    ov.addEventListener('pointerdown', e => {
      if (e.isPrimary && !skip.contains(e.target)) down = e;
    }, { signal });
    const move = e => {
      if (down && e.pointerId === down.pointerId && isSwipe(e.clientX - down.clientX, e.clientY - down.clientY)) begin();
    };
    ov.addEventListener('pointermove', move, { signal });
    for (const type of ['pointerup', 'pointercancel']) ov.addEventListener(type, e => {
      if (type === 'pointerup') move(e);
      if (e.pointerId === down?.pointerId) down = null;
    }, { signal });
  }
  return stop;
}
