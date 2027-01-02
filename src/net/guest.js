import { TURN_MS } from '../battle/session.js';
import { PROTOCOL, validMessage } from './protocol.js';
import { CHARACTERS } from '../data/characters.js';

// ゲストの進行(純粋)。計算はせず、ホストから届いた結果を画面に渡すだけ
// tour: 大会の試合なら { code, mid, ids: 選んだ3体の id }。hello に載せる(2027-01-02)
export function createGuest(team, { deep = false, tour = null, manager = null } = {}) {
  return { phase: 'joining', deep, tour, manager, team, turn: 0, deadlineAt: Infinity, lastDraft: '' };
}

export const guestHello = view => ({ t: 'hello', v: PROTOCOL, team: view.team, deep: view.deep, ...(view.manager ? { manager: view.manager } : {}), ...(view.tour ? { tour: view.tour } : {}) });

const same = view => ({ view, out: null, show: null });

export function onHost(view, msg, now) {
  if (!validMessage(msg)) return same(view);
  switch (msg.t) {
    case 'start':
      // 知らないキャラ(画像の読み込み先に使う id)が入っていたら使わない
      if (!Array.isArray(msg.state?.units) || !msg.state.units.every(u => typeof u?.charId === 'string' && Object.hasOwn(CHARACTERS, u.charId))) return same(view);
      return { view: { ...view, phase: 'battle', turn: msg.state.turn, deadlineAt: Infinity, lastDraft: '' }, out: null, show: { type: 'start', state: msg.state } };
    case 'timer':
      return msg.turn === view.turn ? same({ ...view, deadlineAt: now + msg.ms }) : same(view);
    case 'result': {
      const st = msg.result.state;
      return {
        view: { ...view, phase: st.winner ? 'over' : 'battle', turn: st.turn, deadlineAt: Infinity, lastDraft: '' },
        out: null, show: { type: 'result', result: msg.result },
      };
    }
    case 'error':
      return { view, out: null, show: { type: 'error', reason: msg.reason } };
    case 'wait':   // ホストがまだチームを選んでいる(2027-01-02)
      return { view, out: null, show: { type: 'wait' } };
    default:
      return same(view);
  }
}

export const guestCommands = (view, commands) => ({ t: 'cmd', turn: view.turn, commands });
export const guestReady = view => ({ t: 'ready', turn: view.turn });

export function guestDraft(view, commands) {
  const key = view.turn + ':' + JSON.stringify(commands || {});
  if (key === view.lastDraft) return { view, out: null };
  return { view: { ...view, lastDraft: key }, out: { t: 'draft', turn: view.turn, commands: commands || {} } };
}

export const guestRemaining = (view, now) => (view.deadlineAt === Infinity ? TURN_MS : Math.max(0, view.deadlineAt - now));
