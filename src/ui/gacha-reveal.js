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
// 山札から札が上へ飛ぶ間と時間、マットに並ぶ間と時間
const FLY_GAP = 70;
const FLY_MS = 380, LAND_GAP = 70, LAND_MS = 320;
// 山札の厚み(重ねる札の枚数)。10枚飛んでも束は残る(ユーザーの指示: まだ SSR が眠っていたかもと思えるように)
const DECK_LAYERS = 9;
// 一気にめくるときの次の札までの間。SR は光(350ms)を待つ
const glows = tier => tier === 'SR' || tier === 'teacher';
export const flipDelay = tier => glows(tier) ? 650 : 200;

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
    ${Array.from({ length: DECK_LAYERS }, (_, k) => `<i class="gr-back" style="--k:${DECK_LAYERS - 1 - k}"></i>`).join('')}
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
    audio?.playVoice('ogata', 'roar', { overlap: true, keep: true });   // スキップしても最後まで鳴らす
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
    ov.classList.remove('revealing', 'roaring', 'mat-in');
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
    // 押した click を重ね表示へ上げない(次の演出が足す受け手が同じ click を拾い、山札を飛ばして配ってしまうので)
    $('gacha-again').onclick = e => { e.stopPropagation(); onAgain(); };
    onDone();
  }
  function skipAll() {
    if (signal.aborted) return;
    audio?.stopVoice?.();
    finish();
  }

  // 山札を上へスワイプ: 札が1枚ずつ画面の上へ飛んでいき(スパパパ)、山札が尽きたら
  // 場面が切り替わって、緑のマットに札が並んだ画面になる(2026-12-23 ユーザーの指示)
  function deal() {
    phase = 'dealing';
    deck.inert = true;
    deck.classList.add('dealing');
    audio?.playSe('se-deal-swish');
    const n = slots.length;
    const flyAt = i => FLY_GAP * i;
    for (let i = 0; i < n; i++) {
      const card = el('i', 'gr-back gr-fly');
      card.style.animationDelay = flyAt(i) + 'ms';
      card.style.setProperty('--tilt', ((i % 3) - 1) * 7 + 'deg');
      deck.append(card);
    }
    // 最後の1枚が飛び去って少し間をおいたら、マットの画面に切り替える(束は最後まで残す)
    timer = setTimeout(showMat, flyAt(n - 1) + FLY_MS + 250);
  }
  function showMat() {
    deck.remove();
    ov.classList.remove('mat-in');
    void ov.offsetWidth;
    ov.classList.add('mat-in');   // 場面が切り替わる光
    box.append(...slots);
    const n = slots.length;
    // 札は画面の下の外から1枚ずつ飛んできて、自分の位置に着地する
    slots.forEach((slot, i) => {
      slot.style.setProperty('--rise', (ov.clientHeight - box.offsetTop - slot.offsetTop + 20) + 'px');
      slot.style.animation = `gr-land ${LAND_MS}ms cubic-bezier(.2,.8,.3,1.08) ${LAND_GAP * i}ms backwards`;
    });
    timer = setTimeout(() => {
      for (const slot of slots) { slot.tabIndex = 0; slot.style.animation = ''; }
      phase = 'ready';
    }, LAND_MS + LAND_GAP * (n - 1));
  }

  async function next(i, all) {
    phase = 'flipping';
    const tier = results[i].kind === 'teacher' ? 'teacher' : plan.cards[i].tier;
    const slot = slots[i];
    if (tier === 'SSR') {
      await ssrShow({ layer: $('app'), charId: results[i].charId, audio, signal });
      if (signal.aborted) return;
    }
    // SR は最初の350msで光を走らせ、残りの150msでめくる。
    if (glows(tier)) { slot.classList.add('charged'); audio?.playSe('se-gacha-sr'); }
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
    down = null;
    dragged = isSwipe(dx, dy);
    if (phase === 'deck' && isUpSwipe(dx, dy)) deal();   // 画面のどこからでも上へスワイプで配る(親指で操作しやすいように)
    else if (phase === 'ready' && isMatSwipe(dx, dy)) {
      next(slots.findIndex(s => !s.classList.contains('open')), true);
    }
  }, { signal });
  function activate(e) {
    if (phase === 'deck') deal();
    else if (phase === 'ready') {
      const i = slots.indexOf(e.target.closest('.gr-slot:not(.open)'));
      if (i >= 0) next(i, false);
    }
  }
  ov.addEventListener('click', e => {   // 山札の画面は、どこをタップしても配る
    if (skip.contains(e.target)) return;
    if (!dragged || !e.detail) activate(e);
  }, { signal });
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); }
  }, { signal });
  return stop;
}
