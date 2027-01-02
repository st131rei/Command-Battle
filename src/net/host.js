import { createBattle } from '../battle/state.js';
import { createSession, submit, tick, restartTimer, remainingMs, TURN_MS } from '../battle/session.js';
import { PROTOCOL, validMessage } from './protocol.js';
import { knownFighter } from '../game/fighter-check.js';
import { teamProblem, tourFighter } from '../game/tournament.js';

// ホストの進行(純粋)。戻り値は { match, out: ゲストに送るメッセージ, result: 自分の画面で再生する結果 }
export const READY_CAP_MS = 30000;

const none = match => ({ match, out: [], result: null });

// 知らないキャラ・理論値を超えるステータスをはじく検査は game/fighter-check.js(ここからも出す)
export { knownFighter };

// tour: 大会の試合なら { used: ゲストの使用済み charId, mid?: この試合の mid }(2027-01-02)。
// hostTeam は呼ぶ側が tourFighter で作って渡す。ゲストの強さは送られた team を見ずに hello.tour.ids から作り直す
// hostTeam = null: つながった後に選ぶ(フレンド対戦。2027-01-02)。先に届いたゲストのチームは guestTeam に置き、hostPick で始める
export function createHost(hostTeam, rng, { deep = false, tour = null, manager = null } = {}) {
  return { phase: 'lobby', deep, tour, manager, hostTeam, guestTeam: null, session: null, ready: { A: false, B: false }, resultAt: 0, draftB: null, rng };
}

// ゲストのチーム。受け取れなければ断る理由:
//   'room' = 大会の部屋とふだんの部屋・別の試合の部屋の行き違い(チームを選び直しても入れない)
//   'tour-team' = 大会のチームの問題(選び直せば入れる)、'team' = それ以外(深層の設定の違い・知らないキャラ)
function guestTeamOf(match, msg) {
  const { deep = false } = msg;
  if (!!match.tour !== (msg.tour !== undefined)) return { reason: 'room' };
  if (!match.tour) {
    if (deep !== match.deep) return { reason: 'team' };
    return msg.team.every(f => knownFighter(f, { deep: match.deep })) ? { team: msg.team } : { reason: 'team' };
  }
  if (match.tour.mid !== undefined && msg.tour.mid !== match.tour.mid) return { reason: 'room' };
  if (deep || match.deep) return { reason: 'team' };
  if (teamProblem(msg.tour.ids, Array.isArray(match.tour.used) ? match.tour.used : []) !== '') return { reason: 'tour-team' };
  return { team: msg.tour.ids.map(tourFighter) };
}

function begin(match, guestTeam, now) {
  const state = createBattle(match.hostTeam, guestTeam, { managers: { A: match.manager, B: match.guestManager } });
  const session = createSession(state, now, match.rng);
  return { match: { ...match, phase: 'battle', guestTeam: null, session }, out: [{ t: 'start', state }, { t: 'timer', turn: state.turn, ms: TURN_MS }], result: null };
}

// ホストがチームを決めた。ゲストのチームが届いていれば始める
export function hostPick(match, hostTeam, now) {
  if (match.phase !== 'lobby') return none(match);
  const m = { ...match, hostTeam };
  return m.guestTeam ? begin(m, m.guestTeam, now) : none(m);
}
// 始まる前にゲストが抜けた: 届いていたチームを捨てる(入り直したら hello からやり直す)
export const hostDrop = match => (match.phase === 'lobby' ? { ...match, guestTeam: null, guestManager: null } : match);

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
    const { team, reason } = guestTeamOf(match, msg);
    if (!team) return { match, out: [{ t: 'error', reason }], result: null };
    const joined = { ...match, guestTeam: team, guestManager: msg.manager };
    if (!match.hostTeam) return { match: joined, out: [{ t: 'wait' }], result: null };   // ホストがまだ選んでいる
    return begin(joined, team, now);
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
