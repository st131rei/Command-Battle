import { CHARACTERS, displayName } from '../../data/characters.js';
import { el } from '../dom.js';
import { portrait } from '../portrait.js';
import { introForChar } from '../../data/intros.js';
import { playIntro } from './intro.js';

export function ssrShow({ layer, charId, audio, signal }) {
  const intro = introForChar(charId);
  if (intro) return playIntro(intro, audio, signal, { gacha: true });

  return new Promise(resolve => {
    if (signal?.aborted) return resolve();
    const ch = CHARACTERS[charId];
    const root = el('div', 'ssr-show');
    const skip = el('button', 'gr-skip', 'スキップ');
    const burst = el('div', 'ssr-burst');
    for (let i = 0; i < 36; i++) {
      const spark = el('i');
      spark.style.setProperty('--angle', i * 137.5 + 'deg');
      spark.style.animationDelay = (500 + i % 7 * 65) + 'ms';
      burst.append(spark);
    }
    const pic = portrait({ ...ch, charId }, 'bust');
    const video = el('video');
    video.muted = video.playsInline = true;
    video.preload = 'auto';
    video.src = 'assets/video/gacha/' + charId + '.mp4';
    // playVoice の終了通知は読み込み失敗でも届くので、暗転中に再生可否を調べる。
    const voice = new Audio();
    voice.preload = 'auto';
    voice.src = 'assets/voice/' + ch.friend + '/gacha.mp3';
    root.append(burst, skip);
    layer.append(root);

    let timer, done = false, cut = false;
    function release(media) {
      media.pause();
      media.removeAttribute('src');
      media.load();
    }
    function end() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', end);
      release(video);
      release(voice);
      audio?.stopVoice?.();
      root.remove();
      resolve();
    }
    function cutin() {
      if (done || cut) return;
      cut = true;
      clearTimeout(timer);
      video.remove();
      release(video);
      const band = el('div', 'ssr-band');
      const title = el('div', 'ssr-title');
      title.append(el('strong', null, 'SSR'), el('span', null, displayName(ch)));
      band.append(pic, title);
      root.append(band);
      audio?.playSe('se-cutin');
      audio?.playVoice(ch.friend, voice.readyState >= 2 ? 'gacha' : 'select');
      timer = setTimeout(end, 4500);
    }
    function pose() {
      root.append(pic);
      if (!video.error) {
        video.onplaying = () => { if (!cut && !done) root.append(video); };
        video.onended = video.onerror = () => video.remove();
        video.play().catch(() => video.remove());
      }
      timer = setTimeout(cutin, 2000);
    }
    signal?.addEventListener('abort', end, { once: true });
    skip.onclick = e => { e.stopPropagation(); end(); };   // この SSR の演出だけ飛ばし、札の並びに戻る
    root.onclick = end;   // どこをタップしても、この SSR の演出を飛ばす(ユーザーの指示)
    // 暗転のうなり → 光が弾ける音(火花が出る 0.5 秒後)
    audio?.playSe('se-ssr-dark');
    const boom = setTimeout(() => { if (!done && !cut) audio?.playSe('se-ssr-burst'); }, 450);
    signal?.addEventListener('abort', () => clearTimeout(boom), { once: true });
    timer = setTimeout(pose, 1500);
  });
}
