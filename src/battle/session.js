import { resolveTurn } from './turn.js';
import { mergeCommands } from './commands.js';

// ターン進行。両者のコマンドが揃うか締切で resolveTurn を1回だけ呼ぶ(ホスト側で使う)
export const TURN_MS = 180000;

export function createSession(state, now, rng = Math.random) {
  return { state, turn: state.turn, deadline: state.winner ? Infinity : now + TURN_MS, submitted: { A: null, B: null }, rng };
}

export const remainingMs = (s, now) => (s.deadline === Infinity ? 0 : Math.max(0, s.deadline - now));

function run(s, now, fallback = {}) {
  const pick = side => s.submitted[side] || fallback[side] || {};
  const result = resolveTurn(s.state, mergeCommands(pick('A'), pick('B')), s.rng);
  const session = {
    ...s, state: result.state, turn: result.state.turn,
    deadline: result.state.winner ? Infinity : now + TURN_MS,
    submitted: { A: null, B: null },
  };
  return { session, result };
}

export function submit(s, side, commands, now, turn = s.turn) {
  if (s.state.winner || turn !== s.turn || s.submitted[side]) return { session: s, result: null };
  const next = { ...s, submitted: { ...s.submitted, [side]: commands || {} } };
  if (next.submitted.A && next.submitted.B) return run(next, now);
  return { session: next, result: null };
}

// fallback: 締切時に未提出の側が使う「選びかけ」のコマンド({ A?: cmds, B?: cmds })
export function tick(s, now, fallback = {}) {
  if (s.state.winner || now < s.deadline) return { session: s, result: null };
  return run(s, now, fallback);
}

// ログ再生が終わってから締切(TURN_MS)を数え始めるために使う
export function restartTimer(s, now) {
  return s.state.winner ? s : { ...s, deadline: now + TURN_MS };
}
