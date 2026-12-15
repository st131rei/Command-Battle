import { getUnit, aliveUnits, skillsOf } from './state.js';
import { normalizeCommands, actionOrder, resolveTarget } from './commands.js';
import { effectiveStat } from './damage.js';
import { applySkill, endOfTurn, addGauge, lateMultiplier } from './effects.js';
import { announceTrait } from './traits.js';
import { pick } from './rng.js';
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

// 最終ターンで決着していないときの判定: 倒した敵の数 → 残りの体力の合計 → 引き分け。{ by, winner, a, b } を返す
export function judge(state) {
  const down = side => state.units.filter(u => u.side !== side && !u.alive).length;   // side が倒した数
  const hp = side => state.units.filter(u => u.side === side && u.alive).reduce((t, u) => t + u.hp, 0);
  const pick = (by, a, b) => ({ by, winner: a > b ? 'A' : 'B', a, b });
  if (down('A') !== down('B')) return pick('down', down('A'), down('B'));
  if (hp('A') !== hp('B')) return pick('hp', hp('A'), hp('B'));
  return { by: 'draw', winner: 'draw', a: hp('A'), b: hp('B') };
}

// 1体の行動。対象が倒れていたら同じ側の生存ユニットに移す
function act(ctx, id, cmd, opts = {}) {
  const { state, events, rng } = ctx;
  const u = getUnit(state, id);
  if (!u.alive) return;
  const skillIndex = cmd.skill;
  const skill = opts.skill || skillsOf(u)[skillIndex];
  let target = skill.target === 'enemy' || skill.target === 'ally' ? cmd.target : null;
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
  // 特性「聖なる光」: 攻撃の技(必殺技を除く)のあと、確率で同じ技をもう1回(MP なし・行動ゲージなし)
  const attacks = skill.kind === 'attack' || (skill.kind === 'poison' && skill.power > 0);   // 威力のある毒の技も攻撃
  if (u.alive && u.trait2 === 'holyLight' && skillIndex !== 3 && !opts.skill && attacks && rng() < BALANCE.holyChance) {
    const again = target && !getUnit(state, target).alive ? resolveTarget(state, u, skill, null, rng) : target;
    if (!target || again) {
      announceTrait(ctx, u, 'holyLight');
      applySkill(ctx, u, skill, again, opts);
    }
  }
  addGauge(ctx, u, BALANCE.gauge.action);   // 技を使ったら(攻撃に限らず)+15(必殺技も、0 に戻したあと +15)
}

// 必殺技: そのターンにその側で2人以上が必殺技を選んでいれば連携。撃つのは一番早い必殺のキャラの番にまとめて。
// 連携で撃った必殺技には、そのキャラの連携ボーナス(skill.combo の追加効果)が付く。fired はターン内で共有する
function fireSpecial(ctx, id, cmd, fired, count, extraMult) {
  const u = getUnit(ctx.state, id);
  if (!u.alive) return;
  const mine = fired[u.side];
  // 連携の人数: 必殺技を選んだ仲間のうち、もう撃った人と、まだ生きていてこれから撃つ人(撃つ前に倒れた人は数えない)
  const n = Math.max(1, count[u.side].filter(x => getUnit(ctx.state, x).alive || mine.includes(x)).length);
  const opts = extraMult === 1 ? {} : { mult: extraMult };
  if (n >= 2) {
    ctx.events.push({ type: 'combo', side: u.side, count: n });
    const sk = skillsOf(u)[3];
    if (sk.combo) {
      opts.skill = { ...sk, also: [...(sk.also || []), ...sk.combo.also] };
      ctx.events.push({ type: 'comboBonus', unit: id, text: sk.combo.text });
    }
  }
  mine.push(id);
  act(ctx, id, cmd, opts);
}

export function resolveTurn(input, commands, rng) {
  if (input.winner) return { state: input, events: [] };
  const state = structuredClone(input);
  const ctx = { state, events: [], rng };
  // サドンデス: ダメージが上がるターンの最初に知らせる
  const t = state.turn, { suddenStart, suddenEvery, lastTurn } = BALANCE;
  if (t >= suddenStart && t <= lastTurn && (t - suddenStart) % suddenEvery === 0) {
    const ev = { type: 'late', mult: lateMultiplier(t) };
    if (t === suddenStart) ev.first = true;
    if (t === lastTurn) ev.last = true;
    ctx.events.push(ev);
  }
  const norm = normalizeCommands(state, commands, rng);
  const fired = { A: [], B: [] };
  const count = { A: [], B: [] };   // その側で必殺技を選んだキャラ(連携の倍率)
  for (const [id, c] of Object.entries(norm)) {
    const side = getUnit(state, id).side;
    if (c.skill === 3 || c.second?.skill === 3) count[side].push(id);
  }
  // 連携: 同じ側で必殺技を選んだキャラは、その中で一番早いキャラの番にまとめて続けて撃つ
  // (アンカーで最後を選んだキャラは最後のまま。スモールの2回目は自分の番に動く。ただし最初に動く技は最初に)
  const order = actionOrder(state, norm, rng);
  const anchoredOf = id => { const c = norm[id]; return !!c.anchor && !skillsOf(getUnit(state, id))[c.skill]?.first; };
  const grouped = id => norm[id].skill === 3 && !anchoredOf(id);
  const specialDone = new Set();
  const runCmd = (id, cmd) => {
    const extraMult = anchoredOf(id) ? BALANCE.anchorMult : 1;
    if (cmd.skill === 3) fireSpecial(ctx, id, cmd, fired, count, extraMult);
    else act(ctx, id, cmd, extraMult === 1 ? {} : { mult: extraMult });
  };
  // スモールの2回目に「誰よりも先に動く」技(かばう SSR)を選んだら、2回目だけ最初に動く(1回目は自分の番)
  const firstOf = (id, cmd) => !!skillsOf(getUnit(state, id))[cmd.skill]?.first;
  // 動く順: 最初に動く組(1回目が最初に動く技のキャラと、2回目だけ最初に動くキャラを素早さ順)→ 残りの順番
  const earlySecond = new Set(order.filter(id => norm[id].second && firstOf(id, norm[id].second) && !firstOf(id, norm[id])));
  const front = order.filter(id => firstOf(id, norm[id]) || earlySecond.has(id))
    .map((id, i) => ({ id, i, spd: effectiveStat(getUnit(state, id), 'spd') }))
    .sort((a, b) => b.spd - a.spd || a.i - b.i)
    .map(({ id }) => ({ id, onlySecond: earlySecond.has(id) }));
  const steps = [...front, ...order.filter(id => !firstOf(id, norm[id])).map(id => ({ id }))];
  turnLoop:
  for (const { id, onlySecond } of steps) {
    const u = getUnit(state, id);
    const c = norm[id];
    if (onlySecond) {
      if (u.alive) {
        announceTrait(ctx, u, 'small');
        runCmd(id, c.second);
        if (checkWinner(ctx)) break;
      }
      continue;
    }
    if (!specialDone.has(id)) {
      if (grouped(id)) {
        // この側で最初の必殺技: 同じ側の必殺技を素早さ順にまとめて撃つ
        for (const m of order.filter(x => grouped(x) && !specialDone.has(x) && getUnit(state, x).side === u.side)) {
          specialDone.add(m);
          runCmd(m, norm[m]);
          if (checkWinner(ctx)) break turnLoop;
        }
      } else {
        if (anchoredOf(id) && u.alive) announceTrait(ctx, u, 'anchor');
        runCmd(id, c);
        if (checkWinner(ctx)) break;
      }
    }
    if (c.second && u.alive && !earlySecond.has(id)) {
      announceTrait(ctx, u, 'small');
      runCmd(id, c.second);
      if (checkWinner(ctx)) break;
    }
  }
  if (!state.winner) { endOfTurn(ctx); checkWinner(ctx); }
  if (!state.winner && state.turn >= lastTurn) {
    const j = judge(state);
    ctx.events.push({ type: 'judge', ...j });
    state.winner = j.winner;
    ctx.events.push({ type: 'end', winner: state.winner });
  }
  state.turn += 1;
  return { state, events: ctx.events };
}
