import { getUnit, aliveUnits, skillsOf } from './state.js';
import { normalizeCommands, actionOrder } from './commands.js';
import { applySkill, endOfTurn } from './effects.js';
import { pick } from './rng.js';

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
  let target = cmd.target;
  if (target) {
    const t = getUnit(state, target);
    if (!t.alive) {
      const pool = aliveUnits(state, t.side);
      if (!pool.length) return;
      target = pick(rng, pool).id;
      events.push({ type: 'retarget', actor: id, from: t.id, to: target });
    }
  }
  events.push({ type: 'action', actor: id, skillIndex, name: skill.name });
  u.mp -= skillIndex === 3 ? 0 : skill.mp;
  if (skillIndex === 3) u.gauge = 0;
  applySkill(ctx, u, skill, target, opts);
}

export function resolveTurn(input, commands, rng) {
  if (input.winner) return { state: input, events: [] };
  const state = structuredClone(input);
  const ctx = { state, events: [], rng };
  const norm = normalizeCommands(state, commands, rng);
  const order = actionOrder(state, norm, rng);
  for (const id of [...order.specials, ...order.normals]) {
    act(ctx, id, norm[id]);
    if (checkWinner(ctx)) break;
  }
  if (!state.winner) { endOfTurn(ctx); checkWinner(ctx); }
  state.turn += 1;
  return { state, events: ctx.events };
}
