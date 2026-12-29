import { CHARACTERS } from '../data/characters.js';
import { dogAlive, dogOwner } from './dog.js';
import { getUnit, aliveUnits, nativeSkills, skillsOf, BASIC } from './state.js';
import { normalizeCommands, actionOrder, resolveTarget } from './commands.js';
import { effectiveStat, lateMultiplier } from './damage.js';
import { applySkill, endOfTurn, addGauge } from './effects.js';
import { announceTrait } from './traits.js';
import { pick } from './rng.js';
import { defaultBan } from './spot.js';
import { BALANCE } from '../data/balance.js';

// このバトルの最終ターン(強敵戦は短い)
const lastTurnOf = state => state.lastTurn ?? BALANCE.lastTurn;

function checkWinner(ctx) {
  const { state } = ctx;
  if (state.winner) return true;
  const a = aliveUnits(state, 'A').length, b = aliveUnits(state, 'B').length;
  // みんなで倒すレイド: ボスを倒したら、子分が残っていても A の勝ち(2026-12-25 レビュー)
  const bossDown = !!state.exposedTake && state.units.some(u => u.side === 'B' && !u.alive && CHARACTERS[u.charId]?.boss);
  if (a && b && !bossDown) return false;
  if (bossDown) {
    state.winner = 'A';
    ctx.events.push({ type: 'end', winner: state.winner });
    return true;
  }
  // 強敵戦: 強敵を倒したら、味方が同時に全滅していても A の勝ち(撃破を取りこぼさない。2026-12-16 レビュー)
  state.winner = !a && !b ? (state.raid ? 'A' : 'draw') : a ? 'A' : 'B';
  ctx.events.push({ type: 'end', winner: state.winner });
  return true;
}

// 最終ターンで決着していないときの判定: 倒した敵の数 → 残りの体力の合計 → 引き分け。{ by, winner, a, b } を返す
export function judge(state) {
  const down = side => state.units.filter(u => u.side !== side && !u.alive).length;   // side が倒した数
  const hp = side => state.units.filter(u => u.side === side && u.alive).reduce((t, u) => t + u.hp, 0);
  const result = (by, a, b) => ({ by, winner: a > b ? 'A' : 'B', a, b });
  if (down('A') !== down('B')) return result('down', down('A'), down('B'));
  if (hp('A') !== hp('B')) return result('hp', hp('A'), hp('B'));
  return { by: 'draw', winner: 'draw', a: hp('A'), b: hp('B') };
}

// 1体の行動。対象が倒れていたら同じ側の生存ユニットに移す
function act(ctx, id, cmd, opts = {}) {
  const { state, events, rng } = ctx;
  const u = getUnit(state, id);
  if (!u.alive) return;
  if (u.stuns) {
    events.push({ type: 'stunned', unit: id, stuns: --u.stuns });
    return;
  }
  if (cmd.raidMove) {
    if (!u.charging) {
      u.charging = true;
      events.push({ type: 'charge', unit: id });
      return;
    }
    delete u.charging;
    const strike = CHARACTERS[u.charId].raidStrike;
    events.push({ type: 'action', actor: id, skillIndex: 0, name: strike.name, mp: u.mp, raidStrike: true });
    applySkill(ctx, u, strike, null);
    if (u.alive) {
      // このターン末にも 1 減るので、次の2ターンを残す。
      const mod = { stat: 'def', mult: BALANCE.raid.def, turns: BALANCE.raid.defTurns + 1, exhausted: true };
      u.mods.push(mod);
      events.push({ type: 'exhausted', unit: id, mod });
    }
    return;
  }
  if (u.ban && u.ban.skill === (cmd.basic ? '通常攻撃' : nativeSkills(u)[cmd.skill].name)) {
    // 選んでいた技が先に BAN されたら、MP を使わず通常攻撃になる(2026-12-26 ユーザー指示)。敵を狙っていればその敵、ほかはランダム
    events.push({ type: 'banned', unit: id, skill: u.ban.skill });
    const owner = dogOwner(state, cmd.target);
    const foe = (owner ?? getUnit(state, cmd.target))?.side;
    cmd = { skill: 0, basic: true, target: foe && foe !== u.side ? cmd.target : null };
  }
  const skillIndex = cmd.skill !== 3 && skillsOf(u)[cmd.skill].mp > u.mp ? 0 : cmd.skill;
  // 通常攻撃を選んだら、行動までに MP が戻っても通常攻撃のまま(2026-12-26)
  let skill = opts.skill || (cmd.basic && skillIndex === 0 ? BASIC : skillsOf(u)[skillIndex]);
  let target = skill.target === 'enemy' || skill.target === 'ally' || skill.target === 'allyDown' ? cmd.target : null;
  if (skill.target === 'enemy' && (!target || skillIndex !== cmd.skill)) {
    // MP が足りず技1になったら、生きている敵を狙っていればその敵(BAN と同じ。2026-12-27)、ほかはランダム
    target = resolveTarget(state, u, skill, target, rng);
    if (!target) return;
  } else if (skill.target === 'allyDown') {
    target = resolveTarget(state, u, skill, target, rng);
    // 倒れた味方がいなければ、代わりの効果(祝い済みな音: 味方全員の強化。2026-12-26)
    if (!target && skill.fallback) skill = skill.fallback;
    else if (!target) return;
  } else if (target) {
    const owner = dogOwner(state, target);
    const t = owner ?? getUnit(state, target);
    if (owner ? !dogAlive(owner) : !t.alive) {
      const pool = aliveUnits(state, t.side);
      if (!pool.length) return;
      const from = target;
      target = pick(rng, pool).id;
      events.push({ type: 'retarget', actor: id, from, to: target });
    }
  }
  if (ctx.trackSkills && skillIndex !== 3 && skill.name !== '通常攻撃') u.lastSkill = skill.name;
  u.mp -= skillIndex === 3 ? 0 : skill.mp;
  events.push({ type: 'action', actor: id, skillIndex, name: skill.name, mp: u.mp });
  if (skillIndex === 3) {
    u.gauge = 0;
    events.push({ type: 'gauge', unit: id, value: 0 });
  }
  // BAN の相手が倒れて別の敵に移ったら、封じる技はその敵の既定に選び直す(前の敵の技の位置を使わない。2026-12-26)
  const moved = skill.kind === 'ban' && target !== cmd.target;
  const ban = moved ? defaultBan(getUnit(state, target)) : cmd.ban;
  applySkill(ctx, u, skill, target, { ...opts, delay: cmd.delay, ban, banSkill: moved ? undefined : cmd.banSkill, ult: skillIndex === 3 });
  if (skill.caffeine && u.alive) caffeine(ctx, u);
  // 特性「聖なる光」: 攻撃の技(必殺技を除く)のあと、確率で同じ技をもう1回(MP なし・行動ゲージなし)
  const attacks = skill.kind === 'attack' || (skill.kind === 'poison' && skill.power > 0);   // 威力のある毒の技も攻撃
  if (u.alive && u.trait2 === 'holyLight' && skillIndex !== 3 && !opts.skill && attacks && rng() < BALANCE.holyChance) {
    const again = target && !getUnit(state, target)?.alive && !dogAlive(dogOwner(state, target)) ? resolveTarget(state, u, skill, null, rng) : target;
    if (!target || again) {
      announceTrait(ctx, u, 'holyLight');
      applySkill(ctx, u, skill, again, { ...opts });
    }
  }
  addGauge(ctx, u, BALANCE.gauge.action);   // 技を使ったら(攻撃に限らず)+15(必殺技も、0 に戻したあと +15)
}

// カフェインチャージ: 使うたびに数え、決まった回数でカフェイン中毒(自分が回復無効)
// 中毒のあいだに使うと、数えずに中毒が延びる(2026-12-24 ユーザー指示)。回復無効が切れたら中毒も終わり、また数え始める
function caffeine(ctx, u) {
  if (u.addicted && u.healBlock > 0) {
    u.healBlock += BALANCE.caffeineExtend;
    ctx.events.push({ type: 'caffeine', unit: u.id, count: 0, addicted: true, extended: true });
    ctx.events.push({ type: 'status', unit: u.id, status: 'healBlock', turns: u.healBlock });
    return;
  }
  u.addicted = false;
  u.caffeine += 1;
  ctx.events.push({ type: 'caffeine', unit: u.id, count: u.caffeine });
  if (u.caffeine < BALANCE.caffeineLimit) return;
  u.caffeine = 0;
  u.addicted = true;
  u.healBlock = Math.max(u.healBlock, BALANCE.caffeineBlockTurns);
  ctx.events.push({ type: 'caffeine', unit: u.id, count: 0, addicted: true });
  ctx.events.push({ type: 'status', unit: u.id, status: 'healBlock', turns: u.healBlock });
}

// 特性「乗り換え上手」: ターンの始めに、自分の弱体(倍率 < 1)と回復無効の中からランダムに1つ解く。無ければ乱数を使わない
function transfer(ctx) {
  for (const u of ctx.state.units) {
    if (!u.alive || u.trait !== 'transfer') continue;
    const options = [...u.mods.filter(m => m.mult < 1), ...(u.healBlock > 0 ? ['healBlock'] : [])];
    if (!options.length) continue;
    const pickOne = options[Math.min(options.length - 1, Math.floor(ctx.rng() * options.length))];
    if (pickOne === 'healBlock') { u.healBlock = 0; if (u.addicted) u.addicted = false; }
    else u.mods = u.mods.filter(m => m !== pickOne);
    const removed = pickOne === 'healBlock' ? 'healBlock' : { stat: pickOne.stat, mult: pickOne.mult };
    ctx.events.push({ type: 'trait', unit: u.id, trait: 'transfer', removed, mods: u.mods.map(m => ({ ...m })), healBlock: u.healBlock });
  }
}

// 必殺技: そのターンにその側で2人以上が必殺技を選んでいれば連携。撃つのは一番早い必殺のキャラの番にまとめて。
// 連携で撃った必殺技には、そのキャラの連携ボーナス(skill.combo の追加効果)が付く。fired はターン内で共有する
function fireSpecial(ctx, id, cmd, fired, count, extraMult) {
  const u = getUnit(ctx.state, id);
  if (!u.alive) return;
  if (u.stuns) return act(ctx, id, cmd);
  const mine = fired[u.side];
  // 連携の人数: 必殺技を選んだ仲間のうち、もう撃った人と、まだ生きていてこれから撃つ人(撃つ前に倒れた人は数えない)
  const n = Math.max(1, count[u.side].filter(x => mine.includes(x) || (getUnit(ctx.state, x).alive && !getUnit(ctx.state, x).stuns)).length);
  const opts = extraMult === 1 ? {} : { mult: extraMult };
  if (n >= 2) {
    ctx.events.push({ type: 'combo', side: u.side, count: n });
    const sk = skillsOf(u)[3];
    if (sk.combo) {
      // くじは連携用の確率で1回だけ引く。既存の強化・回復・ゲージは本体と連携の両方を適用する
      const bonus = sk.combo.also;
      const also = (sk.also || []).filter(e => e.kind !== 'lottery' || !bonus.some(b => b.kind === e.kind));
      opts.skill = { ...sk, ...sk.combo.patch, also: [...also, ...bonus] };
      ctx.events.push({ type: 'comboBonus', unit: id, text: sk.combo.text });
    }
  }
  mine.push(id);
  act(ctx, id, cmd, opts);
}

// サドンデス: ダメージが上がるターンの最初に知らせる
function announceLate(ctx) {
  const t = ctx.state.turn, { suddenStart, suddenEvery } = BALANCE, lastTurn = lastTurnOf(ctx.state);
  if (t >= suddenStart && t <= lastTurn && (t - suddenStart) % suddenEvery === 0) {
    const ev = { type: 'late', mult: lateMultiplier(t) };
    if (t === suddenStart) ev.first = true;
    if (t === lastTurn) ev.last = true;
    ctx.events.push(ev);
  }
}

// 動く順の並べ替え。order は actionOrder の結果。{ steps: [{ id, onlySecond? }], earlySecond: 2回目だけ最初に動くキャラ, lateSecond: 1回目だけ最初に動くキャラ }
// スモールの2回目に「誰よりも先に動く」技(かばう SSR)を選んだら、2回目だけ最初に動く(1回目は自分の番)
// 動く順: 最初に動く組(1回目が最初に動く技のキャラと、2回目だけ最初に動くキャラを素早さ順)→ 残りの順番
function actionSteps(state, norm, order) {
  const firstOf = (id, cmd) => !!skillsOf(getUnit(state, id))[cmd.skill]?.first;
  const earlySecond = new Set(order.filter(id => norm[id].second && firstOf(id, norm[id].second) && !firstOf(id, norm[id])));
  const front = order.filter(id => firstOf(id, norm[id]) || earlySecond.has(id))
    .map((id, i) => ({ id, i, spd: effectiveStat(getUnit(state, id), 'spd') }))
    .sort((a, b) => b.spd - a.spd || a.i - b.i)
    .map(({ id }) => ({ id, onlySecond: earlySecond.has(id) }));
  // 1回目が最初に動く技(かばう)で、2回目がふつうの技なら、2回目は自分の番に動く(2026-12-26 不具合: 2回目も最初に動いていた)
  const lateSecond = new Set(order.filter(id => norm[id].second && firstOf(id, norm[id]) && !firstOf(id, norm[id].second)));
  // order ではかばうで先頭にいるので、2回目は素早さの順の位置に入れ直す(最後に動く組より前)
  const rest = order.filter(id => !firstOf(id, norm[id])).map(id => ({ id }));
  const spd = id => effectiveStat(getUnit(state, id), 'spd');
  const lastBand = id => !!norm[id].anchor;
  for (const id of lateSecond) {
    const at = rest.findIndex(r => lastBand(r.id) || spd(r.id) < spd(id));
    rest.splice(at < 0 ? rest.length : at, 0, { id, onlySecond: true });
  }
  const steps = [...front, ...rest];
  return { steps, earlySecond, lateSecond };
}

export function resolveTurn(input, commands, rng) {
  if (input.winner) return { state: input, events: [] };
  const state = structuredClone(input);
  const trackSkills = state.units.some(u => u.charId === 'kinpara-ssr-bd');
  const ctx = { state, events: [], rng, trackSkills };
  const lastTurn = lastTurnOf(state);
  for (const u of state.units) if (u.takenThisTurn !== undefined) u.takenThisTurn = 0;
  announceLate(ctx);
  transfer(ctx);
  const norm = normalizeCommands(state, commands, rng);
  // 連携を数える前に予告と大技を優先する。生存は行動順が来たときに判定。
  if (state.raid) for (const u of aliveUnits(state, 'B')) {
    if (CHARACTERS[u.charId].raidStrike && (u.stuns || u.charging || state.turn % BALANCE.raid.chargeEvery === 0)) {
      norm[u.id] = { skill: 0, raidMove: true };
    }
  }
  const fired = { A: [], B: [] };
  const count = { A: [], B: [] };   // その側で必殺技を選んだキャラ(連携の倍率)
  for (const [id, c] of Object.entries(norm)) {
    const side = getUnit(state, id).side;
    if (c.skill === 3 || c.second?.skill === 3) count[side].push(id);
  }
  // 連携: 同じ側で必殺技を選んだキャラは、その中で一番早いキャラの番にまとめて続けて撃つ
  // スモールの2回目の必殺技(なかた SSR の「かばう → 必殺技」も)も連携の組に入る(2026-12-28 ユーザー指示)
  // アンカーで最後を選んだキャラは最後のまま。最初に動く技は最初に
  const order = actionOrder(state, norm, rng);
  const anchoredOf = id => { const c = norm[id]; return !!c.anchor && !skillsOf(getUnit(state, id))[c.skill]?.first; };
  const specialOf = id => norm[id].skill === 3 ? norm[id] : norm[id].second?.skill === 3 ? norm[id].second : null;
  const grouped = id => !!specialOf(id) && !anchoredOf(id);
  const specialDone = new Set();
  const runCmd = (id, cmd) => {
    const extraMult = anchoredOf(id) ? BALANCE.anchorMult : 1;
    if (cmd.skill === 3) fireSpecial(ctx, id, cmd, fired, count, extraMult);
    else act(ctx, id, cmd, extraMult === 1 ? {} : { mult: extraMult });
  };
  const { steps, earlySecond, lateSecond } = actionSteps(state, norm, order);
  // 必殺技を撃つ番: 1回目の必殺技は自分の番、2回目の必殺技は2回目を動く番
  const specialStep = s => grouped(s.id) && (norm[s.id].skill === 3 ? !s.onlySecond : s.onlySecond ? lateSecond.has(s.id) : !lateSecond.has(s.id));
  const chain = steps.filter(specialStep).map(s => s.id);
  // この側で最初の必殺技: 同じ側の必殺技を動く順にまとめて撃つ(先に倒れた仲間の番では撃たない。2026-12-26)。決着したら true
  const fireChain = side => {
    for (const m of chain.filter(x => !specialDone.has(x) && getUnit(state, x).side === side)) {
      specialDone.add(m);
      if (norm[m].skill !== 3 && getUnit(state, m).alive) announceTrait(ctx, getUnit(state, m), 'small');
      runCmd(m, specialOf(m));
      if (checkWinner(ctx)) return true;
    }
    return false;
  };
  for (const step of steps) {
    const { id, onlySecond } = step;
    const u = getUnit(state, id);
    const c = norm[id];
    if (specialStep(step)) {
      // 必殺技の番。まだ撃っていなければ、ここで連携をまとめて撃つ。1回目がふつうの技なら先に動く
      if (!onlySecond && c.skill !== 3) {
        runCmd(id, c);
        if (checkWinner(ctx)) break;
      }
      if (!specialDone.has(id) && u.alive && fireChain(u.side)) break;
      if (!onlySecond && c.skill === 3 && c.second && u.alive && !earlySecond.has(id)) {
        announceTrait(ctx, u, 'small');
        runCmd(id, c.second);
        if (checkWinner(ctx)) break;
      }
      continue;
    }
    if (onlySecond) {
      if (u.alive) {
        announceTrait(ctx, u, 'small');
        runCmd(id, c.second);
        if (checkWinner(ctx)) break;
      }
      continue;
    }
    if (!(grouped(id) && c.skill === 3)) {
      if (anchoredOf(id) && u.alive) announceTrait(ctx, u, 'anchor');
      runCmd(id, c);
      if (checkWinner(ctx)) break;
    }
    // 2回目の必殺技が連携で撃たれていれば飛ばす
    if (c.second && u.alive && !earlySecond.has(id) && !lateSecond.has(id) && !(grouped(id) && c.second.skill === 3)) {
      announceTrait(ctx, u, 'small');
      runCmd(id, c.second);
      if (checkWinner(ctx)) break;
    }
  }
  if (!state.winner) { endOfTurn(ctx); checkWinner(ctx); }
  if (!state.winner && state.turn >= lastTurn && state.raid) {
    // 強敵戦: 判定せず時間切れ。強敵が残っているので B の勝ち扱い
    ctx.events.push({ type: 'timeUp' });
    state.winner = 'B';
    ctx.events.push({ type: 'end', winner: state.winner });
  }
  if (!state.winner && state.turn >= lastTurn) {
    const j = judge(state);
    ctx.events.push({ type: 'judge', ...j });
    state.winner = j.winner;
    ctx.events.push({ type: 'end', winner: state.winner });
  }
  state.turn += 1;
  return { state, events: ctx.events };
}
