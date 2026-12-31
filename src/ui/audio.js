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

// 勝利は最優先(決着の直前は必ず誰かの「倒れる」声が鳴っているため)
const VOICE_PRIORITY = { victory: 7, 'rage-victory': 7, rage: 6, 'rage-special': 6, 'rage-attack1': 3, 'rage-attack2': 3, 'rage-select': 0, 'allen-chase': 6, 'allen-faint': 6, 'allen-howl': 3, special: 6, faint: 5, attack1: 3, attack2: 3, damage1: 2, damage2: 2, heal: 1, select: 0 };

export function voiceWins(current, next) {
  if (current == null) return true;
  return (VOICE_PRIORITY[next] ?? 0) >= (VOICE_PRIORITY[current] ?? 0);
}

// 音の混ぜ具合(設定の音量に掛ける)。BGM は鳴りっぱなしで声を隠すので控えめに、声は少し大きく(2026-12-13 測って調整)
const MIX = { bgm: 0.5, se: 1, voice: 1.25 };
const WAV_BGM = new Set(['bgm-win', 'bgm-lose']);
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const defaultLoad = url => fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); });

// 鳴らした音1つ分の取っ手: stop() / setVolume(v) / onEnd(f)(終わり・失敗のどちらでも1回呼ぶ)
function handle() {
  const ends = [];
  let ended = false;
  return {
    ends, stopped: false,
    finish() { if (ended) return; ended = true; for (const f of ends) { try { f(); } catch { /* 無視 */ } } },
    onEnd(f) { if (ended) f(); else ends.push(f); },
  };
}

// iPhone でも鳴るよう、AudioContext があればそちらで鳴らす(最初のタップで resume すれば以後は自由に鳴らせる)
function webBackend(ctx, load) {
  const cache = new Map();
  const buffer = url => {
    if (!cache.has(url)) {
      cache.set(url, Promise.resolve().then(() => load(url)).then(b => ctx.decodeAudioData(b)).catch(() => null));
    }
    return cache.get(url);
  };
  return {
    preload(url) { buffer(url); },
    // 着信・アプリの切り替えなどで止まっている(iPhone は自分では戻らない)
    suspended: () => !!ctx.state && ctx.state !== 'running',
    unlock() {
      try { const p = ctx.resume?.(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* 無視 */ }
      try {
        const src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 1, 22050);
        src.connect(ctx.destination);
        src.start(0);
      } catch { /* 無視 */ }
    },
    play(url, volume, loop) {
      const h = handle();
      let node = null, gain = null;
      h.stop = () => { h.stopped = true; try { node?.stop(); } catch { /* 無視 */ } h.finish(); };
      h.setVolume = v => { volume = v; if (gain) gain.gain.value = v; };
      buffer(url).then(buf => {
        if (!buf || h.stopped) { h.finish(); return; }
        gain = ctx.createGain();
        gain.gain.value = volume;
        gain.connect(ctx.destination);
        node = ctx.createBufferSource();
        node.buffer = buf;
        node.loop = loop;
        node.connect(gain);
        node.onended = () => h.finish();
        node.start(0);
        // 止まっている(resume 前・着信などで中断)と onended が来ないので、終わったことにする
        if (ctx.state && ctx.state !== 'running') h.finish();
      }).catch(() => h.finish());
      return h;
    },
  };
}

function elementBackend(makeAudio) {
  return {
    unlock() {
      try {
        const a = makeAudio(SILENT_WAV);
        a.volume = 0;
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch { /* 無視 */ }
    },
    play(url, volume, loop) {
      const h = handle();
      let a = null;
      h.stop = () => { h.stopped = true; try { a?.pause(); } catch { /* 無視 */ } h.finish(); };
      h.setVolume = v => { if (a) a.volume = Math.min(1, v); };
      try { a = makeAudio(url); } catch { h.finish(); return h; }
      a.volume = Math.min(1, volume);
      a.loop = loop;
      a.addEventListener('ended', () => h.finish());
      a.addEventListener('error', () => h.finish());
      try {
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => h.finish());
      } catch { h.finish(); }
      return h;
    },
  };
}

export function createAudio({ settings, makeAudio = src => new Audio(src), ctx = null, load = defaultLoad,
  setTimeout = globalThis.setTimeout }) {
  const out = ctx ? webBackend(ctx, load) : elementBackend(makeAudio);
  let s = { ...settings };
  const voices = new Map();
  function stopVoice() {
    for (const h of voices.keys()) h.stop();
    voices.clear();
  }
  let bgm = null, bgmName = null, bgmLoop = true;

  // 勝利・敗北のジングルは自前で合成した wav(scripts/make-jingles.py)
  const bgmUrl = name => `assets/sound/${name}.${WAV_BGM.has(name) ? 'wav' : 'mp3'}`;
  let ducked = false;
  const bgmVolume = () => s.bgm * MIX.bgm * (ducked ? 0.22 : 1);
  let fading = null;
  function stopFade() {
    fading?.stop();
    fading = null;
  }
  function startBgm(fadeMs = 0) {
    stopFade();
    // 先に外してから止める(勝敗のジングルを止めると onEnd で bgmName が消え、次の曲が始まらなかった。2026-12-20)
    const old = bgm;
    bgm = null;
    if (old && fadeMs > 0) {
      fading = old;
      const steps = 20;
      for (let i = 1; i <= steps; i++) {
        setTimeout(() => {
          if (fading !== old) return;
          old.setVolume(bgmVolume() * (1 - i / steps));
          if (i === steps) stopFade();
        }, fadeMs * i / steps);
      }
    } else old?.stop();
    if (!bgmName) return;
    const h = out.play(bgmUrl(bgmName), bgmVolume(), bgmLoop);
    bgm = h;
    if (!bgmLoop) h.onEnd(() => { if (bgm === h) { bgm = null; bgmName = null; } });
  }

  return {
    unlock() { out.unlock(); },
    // 先に読んで解いておく(オープニングの曲がタップから遅れて始まっていた。2026-12-24)
    duckBgm(value) { ducked = value; bgm?.setVolume(bgmVolume()); },
    preloadBgm(name) { out.preload?.(bgmUrl(name)); },
    suspended() { return !!out.suspended?.(); },
    playSe(name) {
      if (s.muted) return;
      return out.play(`assets/sound/${name}.mp3`, s.se * MIX.se, false);
    },
    // 鳴らした声の取っ手(onEnd で終わりを待てる)を返す。鳴らさなかったら null
    // keep: ほかの声を止めても止めず、最後まで鳴らす(ガチャの確定演出の咆哮。2026-12-23 途中で切れると違和感があるため)
    playVoice(friend, cue, { overlap = false, keep = false } = {}) {
      if (s.muted) return null;
      if (keep) {
        const h = out.play(`assets/voice/${friend}/${cue}.mp3`, Math.min(1.05, s.voice * MIX.voice), false);
        return { onEnd: f => h.onEnd(f) };
      }
      for (const current of voices.values()) if (!voiceWins(current, cue)) return null;
      if (!overlap) stopVoice();
      const h = out.play(`assets/voice/${friend}/${cue}.mp3`, Math.min(1.05, s.voice * MIX.voice), false);   // 声の一番大きい所(0.94)が割れない所まで
      voices.set(h, cue);
      h.onEnd(() => voices.delete(h));
      return { onEnd: f => h.onEnd(f) };
    },
    playBgm(name, { loop = true, fadeMs = 0 } = {}) {
      if (name === bgmName && bgm && !s.muted) return;
      bgmName = name; bgmLoop = loop;
      if (s.muted) { bgm?.stop(); bgm = null; return; }
      startBgm(fadeMs);
    },
    // 声を止める(再生を一時停止したときなど)
    stopVoice,
    stopBgm() { stopFade(); bgm?.stop(); bgm = null; bgmName = null; },
    setSettings(next) {
      const wasMuted = s.muted;
      s = { ...next };
      if (s.muted) { stopFade(); bgm?.stop(); bgm = null; stopVoice(); return; }
      if (wasMuted && bgmName) startBgm();
      else bgm?.setVolume(bgmVolume());
    },
    settings: () => ({ ...s }),
  };
}
