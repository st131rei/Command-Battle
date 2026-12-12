import { createBattle } from './battle/state.js';
import { CHARACTERS } from './data/characters.js';
import { createSession, submit, tick, remainingMs, restartTimer } from './battle/session.js';
import { mountBattle } from './ui/battle-screen.js';
import { createAudio, loadSettings, saveSettings } from './ui/audio.js';

const $ = id => document.getElementById(id);
const fighter = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
const storage = (() => { try { return window.localStorage; } catch { return null; } })();

let settings = loadSettings(storage);
const AC = window.AudioContext || window.webkitAudioContext;
const audio = createAudio({ settings, ctx: AC ? new AC() : null });
function updateSettings(next) {
  settings = { ...next };
  saveSettings(storage, settings);
  audio.setSettings(settings);
}

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
}

// 練習: 自分 = A、相手 = B(毎ターン何も選ばない → 全員 技1・ランダム対象)
function startPractice() {
  const state = createBattle(['p1-ssr', 'p2-sr', 'p3-ssr'].map(fighter), ['p2-ssr', 'p3-sr', 'p1-sr'].map(fighter));
  let session = submit(createSession(state, Date.now()), 'B', {}, Date.now()).session;
  let playing = false;
  show('battle');
  audio.playBgm('bgm-battle');

  const handle = r => {
    if (!r.result) { session = r.session; return; }
    session = r.session;
    playing = true;
    screen.showTurn(r.result, () => {
      playing = false;
      session = restartTimer(session, Date.now());
      if (!session.state.winner) session = submit(session, 'B', {}, Date.now()).session;
    });
  };

  const screen = mountBattle($('battle'), {
    state, mySide: 'A', audio, settings,
    onSettings: updateSettings,
    onSubmit: cmds => handle(submit(session, 'A', cmds, Date.now())),
    onLeave: () => { clearInterval(loop); screen.destroy(); show('home'); audio.playBgm('bgm-home'); },
  });
  const loop = setInterval(() => {
    if (playing) return;
    handle(tick(session, Date.now(), { A: screen.currentCommands() }));
    screen.setRemaining(remainingMs(session, Date.now()));
  }, 250);
}

// iPhone は最初のタップの後でないと音が出ない
let unlocked = false;
document.addEventListener('pointerdown', () => {
  if (unlocked) return;
  unlocked = true;
  audio.unlock();
  if (!$('home').hidden) audio.playBgm('bgm-home');
}, { capture: true });

$('btn-practice').addEventListener('click', startPractice);

// ---- 設定 ----
const VOLS = ['bgm', 'se', 'voice'];
function openSettings() {
  for (const k of VOLS) $(`vol-${k}`).value = Math.round(settings[k] * 100);
  $('opt-muted').checked = settings.muted;
  show('settings');
}
for (const k of VOLS) {
  $(`vol-${k}`).addEventListener('input', e => updateSettings({ ...settings, [k]: Number(e.target.value) / 100 }));
  $(`vol-${k}`).addEventListener('change', () => { if (k === 'se') audio.playSe('se-tap'); });
}
$('opt-muted').addEventListener('change', e => updateSettings({ ...settings, muted: e.target.checked }));
$('btn-settings').addEventListener('click', openSettings);

// ---- クレジット ----
$('btn-credits').addEventListener('click', async () => {
  show('credits');
  const box = $('credits-text');
  box.textContent = '読み込み中…';
  try {
    const r = await fetch('assets/credits.txt', { cache: 'no-cache' });
    box.textContent = r.ok ? await r.text() : 'なし';
  } catch { box.textContent = 'なし'; }
});

for (const b of document.querySelectorAll('.panel .back')) b.addEventListener('click', () => show('home'));

// ---- ホーム画面に追加の案内(ブラウザで開いているときだけ) ----
const installed = ['fullscreen', 'standalone'].some(m => window.matchMedia?.(`(display-mode: ${m})`).matches) || navigator.standalone === true;
$('install-hint').hidden = installed;
