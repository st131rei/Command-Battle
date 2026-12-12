import { createBattle } from './battle/state.js';
import { CHARACTERS } from './data/characters.js';
import { createSession, submit, tick, remainingMs, restartTimer } from './battle/session.js';
import { mountBattle } from './ui/battle-screen.js';

const $ = id => document.getElementById(id);
const fighter = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
}

// 練習: 自分 = A、相手 = B(毎ターン何も選ばない → 全員 技1・ランダム対象)
function startPractice() {
  const state = createBattle(['p1-ssr', 'p2-sr', 'p3-ssr'].map(fighter), ['p2-ssr', 'p3-sr', 'p1-sr'].map(fighter));
  let session = submit(createSession(state, Date.now()), 'B', {}, Date.now()).session;
  let playing = false;
  show('battle');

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
    state, mySide: 'A',
    onSubmit: cmds => handle(submit(session, 'A', cmds, Date.now())),
    onLeave: () => { clearInterval(loop); screen.destroy(); show('home'); },
  });
  const loop = setInterval(() => {
    if (playing) return;
    handle(tick(session, Date.now(), { A: screen.currentCommands() }));
    screen.setRemaining(remainingMs(session, Date.now()));
  }, 250);
}

$('btn-practice').addEventListener('click', startPractice);
