import { CHARACTERS } from '../../data/characters.js';
import { el } from '../dom.js';

export function playIntro(intro, audio, signal) {
  return new Promise(resolve => {
    if (signal.aborted) return resolve();
    const ch = CHARACTERS[intro.char];
    const root = el('div', 'char-intro');
    const stage = el('div', 'ci-stage');
    const skip = el('button', 'ci-skip', 'スキップ');
    const timers = [], sounds = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const art = 'assets/ui/intro/' + intro.id;
    function picture(cls, src) {
      const img = el('img', cls);
      img.src = src;
      img.alt = '';
      return img;
    }
    const field = picture('ci-field', art + '-stadium.jpg');
    const eyes = picture('ci-eyes', art + '-eyes.jpg');
    const card = picture('ci-card', 'assets/chars/' + ch.id + '.jpg');

    function particles(dust) {
      for (let i = 0; i < 26; i++) {
        const dot = el('i', 'ci-dot');
        dot.style.left = i * 37 % 100 + '%';
        dot.style.top = (dust ? 73 : 15) + i * 17 % (dust ? 27 : 85) + '%';
        dot.style.animationDelay = -i * .29 + 's';
        stage.append(dot);
      }
    }
    function end() {
      timers.forEach(clearTimeout);
      signal.removeEventListener('abort', end);
      root.onclick = null;
      root.remove();
      sounds.forEach(h => h?.stop());
      audio.stopVoice();
      audio.duckBgm(false);
      resolve();
    }
    signal.addEventListener('abort', end);
    root.onclick = end;
    stage.append(el('div', 'ci-line'));
    root.append(stage, skip);
    document.body.append(root);
    skip.focus({ preventScroll: true });
    audio.duckBgm(true);
    for (const [ms, cue] of intro.sounds) at(ms, () => sounds.push(audio.playSe(cue)));

    at(1500, () => {
      stage.replaceChildren(field);
      for (let i = 0; i < 4; i++) {
        const shade = el('div', 'ci-shade');
        shade.style.left = i * 25 + '%';
        shade.style.animationDelay = i * .28 + 's';
        stage.append(shade);
      }
      particles(true);
      stage.append(el('div', 'ci-ball'));
    });
    at(3500, () => {
      const quote = el('div', 'ci-quote');
      let delay = 0;
      for (const line of intro.quote) {
        const row = el('div');
        for (const letter of line) {
          const span = el('span', '', letter);
          span.style.animationDelay = delay + 'ms';
          row.append(span);
          delay += 125;
        }
        quote.append(row);
        delay += 250;
      }
      stage.append(quote);
    });
    at(6500, () => stage.replaceChildren(eyes, el('div', 'ci-glint')));
    at(8000, () => stage.replaceChildren(el('div', 'ci-flash')));
    at(8500, () => {
      stage.replaceChildren(card);
      particles(false);
      const plate = el('div', 'ci-plate');
      plate.append(el('small', '', ch.rank), el('strong', '', ch.variant), el('span', '', ch.name));
      stage.append(plate);
      audio.playVoice(ch.friend, intro.voice);
    });
    at(12000, end);
  });
}
