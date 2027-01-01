import { createBattle } from '../battle/state.js';
import { createSession, submit, tick, restartTimer, remainingMs, TURN_MS } from '../battle/session.js';
import { PROTOCOL, validMessage } from './protocol.js';
import { knownFighter } from '../game/fighter-check.js';

// ホストの進行(純粋)。戻り値は { match, out: ゲストに送るメッセージ, result: 自分の画面で再生する結果 }
export const READY_CAP_MS = 30000;

const none = match => ({ match, out: [], result: null });

// 知らないキャラ・理論値を超えるステータスをはじく検査は game/fighter-check.js(ここからも出す)
export { knownFighter };

export function createHost(hostTeam, rng, { deep = false } = {}) {
  return { phase: 'lobby', deep, hostTeam, session: null, ready: { A: false, B: false }, resultAt: 0, draftB: null, rng };
}

function afterResult(match, r, now) {
  const turn = match.session.turn;
  const over = !!r.session.state.winner;
  const next = {
    ...match, phase: over ? 'over' : 'battle',
    session: { ...r.session, deadline: Infinity },
    ready: { A: false, B: false }, resultAt: now, draftB: null,
  };
  return { match: next, out: [{ t: 'result', turn, result: r.result }], result: r.result };
}

function startTimer(match, now) {
  const session = restartTimer(match.session, now);
  return { match: { ...match, session, resultAt: 0 }, out: [{ t: 'timer', turn: session.turn, ms: TURN_MS }], result: null };
}

function markReady(match, side, now) {
  if (match.phase !== 'battle' || match.resultAt === 0) return none(match);
  const ready = { ...match.ready, [side]: true };
  const m = { ...match, ready };
  return ready.A && ready.B ? startTimer(m, now) : none(m);
}

export function onGuest(match, msg, now) {
  if (!validMessage(msg) || match.phase === 'over') return none(match);
  if (msg.t === 'hello') {
    if (match.phase !== 'lobby') return none(match);
    if (msg.v !== PROTOCOL) return { match, out: [{ t: 'error', reason: 'version' }], result: null };
    const { deep = false } = msg;
    if (deep !== match.deep || !msg.team.every(f => knownFighter(f, { deep: match.deep }))) {
      return { match, out: [{ t: 'error', reason: 'team' }], result: null };
    }
    const state = createBattle(match.hostTeam, msg.team);
    const session = createSession(state, now, match.rng);
    return { match: { ...match, phase: 'battle', session }, out: [{ t: 'start', state }, { t: 'timer', turn: state.turn, ms: TURN_MS }], result: null };
  }
  if (match.phase !== 'battle') return none(match);
  const cur = match.session.turn;
  switch (msg.t) {
    case 'cmd': {
      if (msg.turn !== cur) return none(match);
      const r = submit(match.session, 'B', msg.commands, now, msg.turn);
      return r.result ? afterResult(match, r, now) : none({ ...match, session: r.session });
    }
    case 'draft':
      return msg.turn === cur ? none({ ...match, draftB: msg.commands }) : none(match);
    case 'ready':
      return msg.turn === cur ? markReady(match, 'B', now) : none(match);
    default:
      return none(match);
  }
}

export function onHostCommands(match, commands, now) {
  if (match.phase !== 'battle') return none(match);
  const r = submit(match.session, 'A', commands, now);
  return r.result ? afterResult(match, r, now) : none({ ...match, session: r.session });
}

// turn: 再生したターンの番号(再生を始めたときの match.session.turn)。今のターンと違えば、前のターンの再生の終わりなので無視する
// (前の再生中に次の結果が届くと、古い再生の完了が後から届くことがある。2026-12-19)
export function onHostReady(match, now, turn = match.session?.turn) {
  if (match.session && turn !== match.session.turn) return none(match);
  return markReady(match, 'A', now);
}

export function onTick(match, now, hostDraft) {
  if (match.phase !== 'battle') return none(match);
  if (match.resultAt > 0) return now - match.resultAt >= READY_CAP_MS ? startTimer(match, now) : none(match);
  const r = tick(match.session, now, { A: hostDraft || {}, B: match.draftB || {} });
  return r.result ? afterResult(match, r, now) : none(match);
}

export const hostRemaining = (match, now) =>
  !match.session || match.session.deadline === Infinity ? TURN_MS : remainingMs(match.session, now);
