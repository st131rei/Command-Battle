import { getUnit, aliveUnits, skillsOf } from './state.js';
import { normalizeCommands, actionOrder, resolveTarget } from './commands.js';
import { applySkill, endOfTurn, addGauge } from './effects.js';
import { announceFirstStrike } from './traits.js';
import { pick } from './rng.js';
import { FRIENDSHIPS } from '../data/characters.js';
import { BALANCE } from '../data/balance.js';

function checkWinner(ctx) {
  const { state } = ctx;
  if (state.winner) return true;
  const a = aliveUnits(state, 'A').length, b = aliveUnits(state, 'B').length;
  if (a && b) return false;
  state.winner = !a && !b ? 'draw' : a ? 'A' : 'B';
  ctx.events.push({ type: 'end', winner: state.winner });
  return true;
}

// 1体の行動。対象が倒れていたら同じ側の生存ユニットに移す
function act(ctx, id, cmd, opts = {}) {
  const { state, events, rng } = ctx;
  const u = getUnit(state, id);
  if (!u.alive) return;
  const skillIndex = cmd.skill;
  const skill = opts.skill || skillsOf(u)[skillIndex];
  let target = skill.target === 'enemy' || skill.target === 'ally' ? cmd.target : null;
  // 友情技は元の必殺技と対象の種類が違うことがある。合わなければ選び直す
  if (opts.skill && (skill.target === 'enemy' || skill.target === 'ally')) {
    const t = getUnit(state, target);
    if (!t || !t.alive) target = resolveTarget(state, u, skill, target, rng);
    else if ((skill.target === 'enemy') === (t.side === u.side)) target = resolveTarget(state, u, skill, null, rng);
  }
  if (target) {
    const t = getUnit(state, target);
    if (!t.alive) {
      const pool = aliveUnits(state, t.side);
      if (!pool.length) return;
      target = pick(rng, pool).id;
      events.push({ type: 'retarget', actor: id, from: t.id, to: target });
    }
  }
  u.mp -= skillIndex === 3 ? 0 : skill.mp;
  events.push({ type: 'action', actor: id, skillIndex, name: skill.name, mp: u.mp });
  if (skillIndex === 3) {
    u.gauge = 0;
    events.push({ type: 'gauge', unit: id, value: 0 });
  }
  applySkill(ctx, u, skill, target, opts);
  addGauge(ctx, u, BALANCE.gauge.action);   // 技を使ったら(攻撃に限らず)+15
}

// 必殺技: そのターンに側ごとに撃った数で連携倍率、友情ペアなら2発目を友情技に差し替える
// (間に通常の技が挟まっても数える)。fired / usedPairs はターン内で共有する
function fireSpecial(ctx, id, norm, fired, usedPairs) {
  const u = getUnit(ctx.state, id);
  if (!u.alive) return;
  const mine = fired[u.side];
  const n = mine.length + 1;
  const opts = { mult: BALANCE.combo[n - 1] };
  let partner = null, f = null;
  for (const p of mine) {
    f = FRIENDSHIPS.findIndex(fr => !usedPairs.has(u.side + fr.pair.join()) &&
      fr.pair.includes(u.friend) && fr.pair.includes(p.friend) && u.friend !== p.friend);
    if (f >= 0) { partner = p; break; }
  }
  if (n >= 2) ctx.events.push({ type: 'combo', side: u.side, count: n, mult: opts.mult });
  if (partner) {
    const fr = FRIENDSHIPS[f];
    usedPairs.add(u.side + fr.pair.join());
    opts.skill = fr.skill;
    ctx.events.push({ type: 'friendship', units: [partner.id, u.id], name: fr.skill.name });
  }
  mine.push(u);
  act(ctx, id, norm[id], opts);
}

export function resolveTurn(input, commands, rng) {
  if (input.winner) return { state: input, events: [] };
  const state = structuredClone(input);
  const ctx = { state, events: [], rng };
  if (state.turn === BALANCE.lateStart + 1) ctx.events.push({ type: 'late' });   // 長期戦の始まりを知らせる
  const norm = normalizeCommands(state, commands, rng);
  const fired = { A: [], B: [] }, usedPairs = new Set();
  for (const id of actionOrder(state, norm, rng)) {
    announceFirstStrike(ctx, getUnit(state, id));
    if (norm[id].skill === 3) fireSpecial(ctx, id, norm, fired, usedPairs);
    else act(ctx, id, norm[id]);
    if (checkWinner(ctx)) break;
  }
  if (!state.winner) { endOfTurn(ctx); checkWinner(ctx); }
  state.turn += 1;
  return { state, events: ctx.events };
}
