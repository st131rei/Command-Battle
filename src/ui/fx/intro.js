import { CHARACTERS } from '../../data/characters.js';
import { el } from '../dom.js';

export function playIntro(intro, audio, signal, { gacha = false } = {}) {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve();
    let done = false;
    const ch = CHARACTERS[intro.char];
    const root = el('div', (gacha ? 'char-intro ci-from-gacha' : 'char-intro') + ' ci-' + intro.id);
    const stage = el('div', 'ci-stage');
    root.tabIndex = -1;
    const timers = [], sounds = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const art = 'assets/ui/intro/' + intro.id;
    function picture(cls, src) {
      const img = el('img', cls);
      img.src = src;
      img.alt = '';
      return img;
    }
    const field = picture('ci-field', art + '-' + intro.bg + '.jpg');
    const eyes = picture('ci-eyes', art + '-eyes.jpg');
    const card = picture('ci-card', 'assets/chars/' + ch.id + '.jpg');
    const cardBg = picture('ci-card-bg', 'assets/chars/' + ch.id + '.jpg');

    function particles(dust) {
      for (let i = 0; i < 26; i++) {
        const dot = el('i', 'ci-dot');
        dot.style.left = i * 37 % 100 + '%';
        dot.style.top = (dust ? 73 : 15) + i * 17 % (dust ? 27 : 85) + '%';
        dot.style.animationDelay = -i * .29 + 's';
        stage.append(dot);
      }
    }
    function end(bannerId) {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      signal?.removeEventListener('abort', cancel);

      root.remove();
      sounds.forEach(h => h?.stop());
      audio?.stopVoice?.();
      if (!gacha) audio.duckBgm(false);
      resolve(bannerId);
    }
    const cancel = () => end();
    signal?.addEventListener('abort', cancel);
    stage.append(el('div', 'ci-line'));
    root.append(stage);
    if (gacha) {
      root.append(el('button', 'ci-skip', 'スキップ'));
      root.onclick = cancel;
    }
    document.body.append(root);
    root.focus({ preventScroll: true });
    if (!gacha) audio.duckBgm(true);
    for (const [ms, cue] of intro.sounds) at(ms, () => sounds.push(audio?.playSe(cue)));

    at(1500, () => {
      stage.replaceChildren(field);
      for (let i = 0; i < 4; i++) {
        const shade = el('div', 'ci-shade');
        shade.style.left = i * 25 + '%';
        shade.style.animationDelay = i * .28 + 's';
        stage.append(shade);
      }
      particles(true);
      if (intro.prop) stage.append(el('div', 'ci-' + intro.prop));
    });
    at(3500, () => {
      const quote = el('div', 'ci-quote');
      audio?.playVoice(intro.id, 'intro-quote');
      for (const [i, line] of intro.quote.entries()) {
        let delay = i === 0 ? 300 : 1800;
        const row = el('div');
        for (const letter of line) {
          const span = el('span', '', letter);
          span.style.animationDelay = delay + 'ms';
          row.append(span);
          delay += i === 0 ? 325 : 200;
        }
        quote.append(row);
      }
      stage.append(quote);
    });
    at(7700, () => stage.replaceChildren(eyes, el('div', 'ci-glint')));
    at(9200, () => stage.replaceChildren(el('div', 'ci-flash')));
    at(9700, () => {
      root.classList.add('ci-reveal');
      stage.replaceChildren(cardBg, card);
      particles(false);
      const plate = el('div', 'ci-plate');
      plate.append(el('small', '', ch.rank), el('strong', '', ch.variant), el('span', '', ch.name));
      stage.append(plate);
      const voice = audio?.playVoice(intro.id, 'intro-call');
      if (gacha) {
        // 札の登場(.55s + .65s)と声の両方が終わってから1秒待つ。
        let plateReady = false, voiceEnded = !voice;
        function advance() {
          if (!done && plateReady && voiceEnded) at(1000, cancel);
        }
        at(1200, () => { plateReady = true; advance(); });
        voice?.onEnd(() => { voiceEnded = true; advance(); });
      }
    });
    if (gacha) return;
    at(13200, () => {
      const close = el('button', 'ci-close', '×');
      close.setAttribute('aria-label', '閉じる');
      close.onclick = () => end();
      const gacha = el('button', 'ci-gacha');
      const last = new Date(intro.banner.end - 1 + 9 * 3600000);
      const until = last.getUTCMonth() + 1 + '/' + last.getUTCDate() + ' まで';
      const info = el('small');
      info.append(el('b', '', '期間限定'), until);
      gacha.append(info, el('span', '', intro.banner.name), el('strong', '', '限定ガチャを回す'));
      gacha.onclick = () => end(intro.banner.id);
      root.append(close, gacha);
      close.focus({ preventScroll: true });
    });
  });
}
