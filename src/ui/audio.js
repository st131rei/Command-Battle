// 音: 設定の読み書き(純粋)と再生。ファイルが無い・鳴らせないときは黙って何もしない
export const DEFAULT_SETTINGS = { bgm: 0.4, se: 0.6, voice: 0.8, muted: false, speed: 1 };
const KEY = 'cb-settings';

const vol = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : d);

export function loadSettings(storage) {
  let raw = null;
  try { raw = JSON.parse(storage.getItem(KEY)); } catch { raw = null; }
  const d = DEFAULT_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d };
  return {
    bgm: vol(raw.bgm, d.bgm), se: vol(raw.se, d.se), voice: vol(raw.voice, d.voice),
    muted: typeof raw.muted === 'boolean' ? raw.muted : d.muted,
    speed: raw.speed === 1 || raw.speed === 2 ? raw.speed : d.speed,
  };
}

export function saveSettings(storage, settings) {
  try { storage.setItem(KEY, JSON.stringify(settings)); } catch { /* 保存できなくても遊べる */ }
}

export const VOICE_PRIORITY = { special: 6, faint: 5, victory: 4, attack1: 3, attack2: 3, damage1: 2, damage2: 2, heal: 1, select: 0 };

export function voiceWins(current, next) {
  if (current == null) return true;
  return (VOICE_PRIORITY[next] ?? 0) >= (VOICE_PRIORITY[current] ?? 0);
}

export function createAudio({ settings, makeAudio = src => new Audio(src) }) {
  let s = { ...settings };
  let voice = null, voiceCue = null;
  let bgm = null, bgmName = null, bgmLoop = true;

  function start(src, volume, loop = false) {
    let a;
    try { a = makeAudio(src); } catch { return null; }
    a.volume = volume;
    a.loop = loop;
    a.addEventListener('error', () => {});
    try {
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* 鳴らせない */ }
    return a;
  }
  const stop = a => { try { a?.pause(); } catch { /* 無視 */ } };

  function startBgm() {
    stop(bgm);
    bgm = bgmName ? start(`assets/sound/${bgmName}.mp3`, s.bgm, bgmLoop) : null;
  }

  return {
    // iPhone は触れた直後に一度鳴らすと、以後の再生が許される
    unlock() {
      try {
        const a = makeAudio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=');
        a.volume = 0;
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch { /* 無視 */ }
    },
    playSe(name) {
      if (s.muted) return;
      start(`assets/sound/${name}.mp3`, s.se);
    },
    playVoice(friend, cue) {
      if (s.muted) return;
      if (voice && !voiceWins(voiceCue, cue)) return;
      stop(voice);
      const a = start(`assets/voice/${friend}/${cue}.mp3`, s.voice);
      if (!a) { voice = null; voiceCue = null; return; }
      voice = a; voiceCue = cue;
      const done = () => { if (voice === a) { voice = null; voiceCue = null; } };
      a.addEventListener('ended', done);
      a.addEventListener('error', done);
    },
    playBgm(name, { loop = true } = {}) {
      if (name === bgmName && bgm && !s.muted) return;
      bgmName = name; bgmLoop = loop;
      if (s.muted) { stop(bgm); bgm = null; return; }
      startBgm();
    },
    stopBgm() { stop(bgm); bgm = null; bgmName = null; },
    setSettings(next) {
      const wasMuted = s.muted;
      s = { ...next };
      if (s.muted) { stop(bgm); bgm = null; stop(voice); voice = null; voiceCue = null; return; }
      if (wasMuted && bgmName) startBgm();
      else if (bgm) bgm.volume = s.bgm;
    },
    settings: () => ({ ...s }),
  };
}
