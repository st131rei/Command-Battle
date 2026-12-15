import { createBattle } from '../battle/state.js';
import { createSession, submit, tick, restartTimer, remainingMs, TURN_MS } from '../battle/session.js';
import { PROTOCOL, validMessage } from './protocol.js';
import { CHARACTERS } from '../data/characters.js';
import { maxStatsWithDeep } from '../game/growth.js';
import { DEEP } from '../data/deep.js';

// ホストの進行(純粋)。戻り値は { match, out: ゲストに送るメッセージ, result: 自分の画面で再生する結果 }
export const READY_CAP_MS = 30000;

const none = match => ({ match, out: [], result: null });

// 古いページのゲストが知らないキャラを送ってきてもホストが止まらないように確かめる。
// ステータスは理論値(Lv50・覚醒5・上限まで)を超えたらはじく(セーブを書き換えて無敵にならないように)
const STAT_KEYS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];
// 深層解放(2026-12-15)の分も理論値に入れる。特別な効果は知っている種類で、2マス分の SSR まで
const withinMax = f => { const m = maxStatsWithDeep(f.charId); return Object.keys(m).every(k => !(k in f.stats) || f.stats[k] <= m[k] + 1); };
const okDeep = d => d === undefined || (!!d && typeof d === 'object' && !Array.isArray(d) && Object.entries(d).every(([k, v]) =>
  Object.hasOwn(DEEP.kinds, k) && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= DEEP.special.length * DEEP.kinds[k].SSR + 1e-9)
  // 特別なマスは 2 つ: 種類ごとに最低何マス要るかを足して、2 を超えたらはじく
  && Object.entries(d).reduce((a, [k, v]) => a + Math.ceil(v / DEEP.kinds[k].SSR - 1e-9), 0) <= DEEP.special.length);
export const knownFighter = f => Object.hasOwn(CHARACTERS, f.charId) && !CHARACTERS[f.charId].hidden
  && STAT_KEYS.every(k => typeof f.stats[k] === 'number' && Number.isFinite(f.stats[k]) && f.stats[k] >= 0)
  && withinMax(f) && okDeep(f.deep);

export function createHost(hostTeam, now, rng) {
  return { phase: 'lobby', hostTeam, session: null, ready: { A: false, B: false }, resultAt: 0, draftB: null, rng };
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
    if (!msg.team.every(knownFighter)) return { match, out: [{ t: 'error', reason: 'team' }], result: null };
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

export function onHostReady(match, now) {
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
