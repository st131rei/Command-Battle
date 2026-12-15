import { BALANCE } from '../data/balance.js';
import { aliveUnits, enemySide } from './state.js';
import { calcDamage, effectiveStat } from './damage.js';
import { tryRevive, blocksPoison, rollCounterTrait, announceTrait } from './traits.js';

export function addGauge(ctx, unit, amount) {
  if (!unit.alive) return;
  // 速読など: 必殺ゲージの上昇量の倍率(mods の stat 'gauge')
  const boost = unit.mods.filter(m => m.stat === 'gauge').reduce((a, m) => a * m.mult, 1);
  const g = unit.deep?.gauge || 0;   // 深層解放: たまりやすい(端数は切り捨て)
  const v = Math.min(unit.gaugeMax, unit.gauge + (g ? Math.floor(amount * boost * (1 + g) + 1e-9) : Math.round(amount * boost)));
  if (v === unit.gauge) return;
  unit.gauge = v;
  ctx.events.push({ type: 'gauge', unit: unit.id, value: v });
}

// HP を減らし、0 になったら戦闘不能にする。倒したら true
export function applyHpLoss(ctx, unit, amount) {
  unit.hp = Math.max(0, unit.hp - amount);
  if (unit.hp > 0) return false;
  if (tryRevive(ctx, unit)) return false;
  unit.alive = false;
  ctx.events.push({ type: 'faint', unit: unit.id });
  return true;
}

// サドンデス: suddenStart ターン目から 1.5倍、suddenEvery ターンごとに +0.5(10〜14: 1.5、15〜19: 2、20: 2.5)
export function lateMultiplier(turn) {
  const { suddenStart, suddenEvery, suddenFirst, suddenStep } = BALANCE;
  if (turn < suddenStart) return 1;
  return suddenFirst + Math.floor((turn - suddenStart) / suddenEvery) * suddenStep;
}

// opts.single: 敵からの単体攻撃(作用・反作用の記録と、特性「身代わり」のやけどに使う)
export function dealDamage(ctx, actor, target, power, opts = {}) {
  const mult = (opts.mult ?? 1) * (opts.takeMult ?? 1) * lateMultiplier(ctx.state.turn);
  const { amount, crit } = calcDamage(actor, target, power, ctx.rng, { ...opts, mult });
  ctx.events.push({ type: 'damage', actor: actor.id, target: target.id, amount, crit, hp: Math.max(0, target.hp - amount) });
  if (opts.single && !opts.isCounter) {
    target.takenSingle += amount;
    if (target.trait === 'decoy' && actor.alive) {   // 知らせは身代わりのときだけ(続けて2回出さない)
      addDot(ctx, target, actor, 'burn', BALANCE.decoyBurnTurns, BALANCE.decoyBurnRatio);
    }
  }
  const killed = applyHpLoss(ctx, target, amount);
  if (killed) addGauge(ctx, actor, BALANCE.gauge.kill);
  addGauge(ctx, target, BALANCE.gauge.hit);
  return killed;
}

export function statusChance(actor, target, chance) {
  const v = chance + (effectiveStat(actor, 'foc') - effectiveStat(target, 'foc')) * BALANCE.statusChanceFocus;
  return Math.min(BALANCE.statusChanceMax, Math.max(BALANCE.statusChanceMin, v));
}

function targetsOf(ctx, actor, skill, targetId) {
  const { state } = ctx;
  switch (skill.target) {
    case 'enemyAll': return aliveUnits(state, enemySide(actor.side));
    case 'allyAll': return aliveUnits(state, actor.side);
    case 'self': return [actor];
    default: return state.units.filter(u => u.id === targetId && u.alive);
  }
}

// 単体の攻撃(attack / poison)は、相手側に身代わりがいればそちらが受ける。
// かばうの構えが優先。いなければ特性「身代わり」のキャラが確率で受ける
function coverTarget(ctx, actor, skill, target) {
  if (skill.target !== 'enemy' || (skill.kind !== 'attack' && skill.kind !== 'poison')) return target;
  const mates = aliveUnits(ctx.state, target.side).filter(u => u.id !== target.id);
  let guard = mates.find(u => u.guarding);
  if (!guard) {
    const decoy = mates.find(u => u.trait === 'decoy');
    if (decoy && ctx.rng() < BALANCE.decoyChance) { guard = decoy; announceTrait(ctx, decoy, 'decoy'); }
  }
  if (!guard) return target;
  ctx.events.push({ type: 'cover', guard: guard.id, for: target.id });
  return guard;
}

// 全体攻撃(attack / poison)を「死ぬ気でかばう」の構えの味方が代わりに受ける。構えたキャラ自身の分はそのまま
function wideCover(ctx, skill, target, announce) {
  if (skill.target !== 'enemyAll' || (skill.kind !== 'attack' && skill.kind !== 'poison')) return target;
  const guard = aliveUnits(ctx.state, target.side).find(u => u.id !== target.id && u.guarding && u.guardWide);
  if (!guard) return target;
  if (announce) ctx.events.push({ type: 'cover', guard: guard.id, for: target.id });
  return guard;
}

// 継続ダメージを付ける(かけた人の攻撃 × 倍率)。turns・ratio を省くと種類ごとの既定
function addDot(ctx, from, t, kind, turns, ratio) {
  const d = BALANCE.dots[kind];
  const n = turns ?? d.turns;
  t.dots.push({ kind, dmg: Math.max(1, Math.round(effectiveStat(from, 'atk') * (ratio ?? d.ratio))), turns: n, from: from.id });
  ctx.events.push({ type: 'status', unit: t.id, status: kind, turns: n, dots: dotsOf(t) });
}

// 単体攻撃を受けて生きていれば反撃する。反撃は反撃を呼ばない
function maybeCounter(ctx, attacker, target, skill, opts) {
  if (opts.isCounter || skill.target !== 'enemy' || !target.alive || !attacker.alive) return;
  if (!target.countering && !rollCounterTrait(ctx, target)) return;
  ctx.events.push({ type: 'counter', unit: target.id, target: attacker.id });
  dealDamage(ctx, target, attacker, BALANCE.counterPower, { isCounter: true });
}

function addMod(ctx, unit, skill) {
  unit.mods.push({ stat: skill.stat, mult: skill.mult, turns: skill.turns });
  ctx.events.push({ type: 'mod', unit: unit.id, stat: skill.stat, mult: skill.mult, turns: skill.turns });
}

// 継続ダメージの一覧(表示・イベント用のコピー)
export const dotsOf = unit => unit.dots.map(d => ({ ...d }));

// HP を回復する(最大 HP まで)。倒れていれば何もしない
export function healUnit(ctx, unit, amount) {
  if (!unit.alive) return;
  if (unit.healBlock > 0) { ctx.events.push({ type: 'healBlocked', unit: unit.id }); return; }   // 回復無効化
  const v = Math.min(unit.stats.hp, unit.hp + Math.max(0, Math.round(amount)));
  if (v === unit.hp) return;
  ctx.events.push({ type: 'heal', unit: unit.id, amount: v - unit.hp, hp: v });
  unit.hp = v;
}

export function applySkill(ctx, actor, skill, targetId, opts = {}) {
  let hitId = targetId;   // 単体技で実際に当たった相手(身代わりならそちら)
  for (const t0 of targetsOf(ctx, actor, skill, targetId)) {
    if (!t0.alive || !actor.alive) continue;
    const t = skill.target === 'enemyAll' ? wideCover(ctx, skill, t0, !opts.isExtra) : opts.noCover ? t0 : coverTarget(ctx, actor, skill, t0);
    if (skill.target === 'enemy' || skill.target === 'ally') hitId = t.id;
    // かばった相手が受けるダメージの倍率(かばう SSR は 1.3、死ぬ気でかばうは 1.2)
    const takeMult = t !== t0 ? t.guardMult : 1;
    const hit = skill.target === 'enemy' ? { ...opts, single: true, takeMult, pierce: skill.pierce }
      : { ...opts, takeMult, pierce: skill.pierce };
    switch (skill.kind) {
      case 'attack':
        dealDamage(ctx, actor, t, skill.power, hit);
        maybeCounter(ctx, actor, t, skill, opts);
        break;
      case 'poison': {   // 継続ダメージ(毒・打撲・電気・食撃・やけど)。skill.dot が種類(省略時は毒)
        if (skill.power) dealDamage(ctx, actor, t, skill.power, hit);
        const kind = skill.dot || 'poison';
        if (t.alive && !(kind === 'poison' && blocksPoison(ctx, t))) {
          if (skill.sure || ctx.rng() < statusChance(actor, t, skill.chance)) addDot(ctx, actor, t, kind, skill.turns);
          else ctx.events.push({ type: 'miss', actor: actor.id, target: t.id });
        }
        if (skill.power) maybeCounter(ctx, actor, t, skill, opts);
        break;
      }
      case 'buff':
        addMod(ctx, t, skill);
        break;
      case 'debuff':
        if (skill.sure || ctx.rng() < statusChance(actor, t, skill.chance)) addMod(ctx, t, skill);
        else ctx.events.push({ type: 'miss', actor: actor.id, target: t.id });
        break;
      case 'guard':
        t.guarding = true;
        t.guardMult = skill.takeMult ?? 1;
        t.guardWide = !!skill.wide;   // 死ぬ気でかばう: 全体攻撃もかばう
        ctx.events.push({ type: 'stance', unit: t.id, stance: 'guard' });
        break;
      case 'counter':
        t.countering = true;
        ctx.events.push({ type: 'stance', unit: t.id, stance: 'counter' });
        break;
      case 'gauge':
        addGauge(ctx, t, skill.amount);
        break;
      case 'mp': {   // MP を回復する
        const v = Math.min(t.stats.mp, t.mp + skill.amount);
        if (v !== t.mp) { t.mp = v; ctx.events.push({ type: 'mp', unit: t.id, mp: v, gain: true }); }
        break;
      }
      case 'healBlock':   // 回復無効化(必ず付く。長いほうを残す)
        t.healBlock = Math.max(t.healBlock, skill.turns);
        ctx.events.push({ type: 'status', unit: t.id, status: 'healBlock', turns: t.healBlock });
        break;
      case 'reaction': {   // 作用・反作用: このターン受けた単体攻撃のダメージ × ratio(防御無視・会心なし)
        const amount = Math.round(actor.takenSingle * skill.ratio);
        if (amount <= 0) { ctx.events.push({ type: 'noEffect', actor: actor.id }); break; }
        ctx.events.push({ type: 'damage', actor: actor.id, target: t.id, amount, crit: false, hp: Math.max(0, t.hp - amount) });
        if (applyHpLoss(ctx, t, amount)) addGauge(ctx, actor, BALANCE.gauge.kill);
        addGauge(ctx, t, BALANCE.gauge.hit);
        break;
      }
      case 'catalyst': {   // 触媒: かかっている継続ダメージを、その場でもう1回分(残りターンは減らない)
        if (!t.dots.length) { ctx.events.push({ type: 'noEffect', actor: actor.id }); break; }
        const now = dotsOf(t);
        for (const d of [...t.dots]) { if (!t.alive) break; dotTick(ctx, t, d, now); }
        break;
      }
      case 'extendDots':   // 劇薬: 継続ダメージの残り +amount ターン
        if (!t.dots.length) break;
        t.dots = t.dots.map(d => ({ ...d, turns: d.turns + skill.amount }));
        ctx.events.push({ type: 'extend', unit: t.id, dots: dotsOf(t) });
        break;
      case 'heal':
        if (skill.cure && t.dots.length) {   // 治療: 継続ダメージをすべて消す
          t.dots = [];
          ctx.events.push({ type: 'cure', unit: t.id });
        }
        if (skill.soften) {   // 半減: 毒・やけどの効果量を半分(一度半分にしたものはそのまま)
          let n = 0;
          t.dots = t.dots.map(d => (BALANCE.softenKinds.includes(d.kind) && !d.halved ? (n++, { ...d, dmg: Math.max(1, Math.round(d.dmg / 2)), halved: true }) : d));
          if (n) ctx.events.push({ type: 'soften', unit: t.id, dots: dotsOf(t) });
        }
        healUnit(ctx, t, t.stats.hp * skill.ratio);
        break;
    }
  }
  // 追加効果: 本体のあとに、同じ対象指定で順に(アンカーの倍率などは本体だけ)
  for (const extra of skill.also || []) {
    if (!actor.alive) break;
    // 本体と同じ種類の単体対象なら本体が実際に当たった相手へ(身代わりの判定はもうしない)
    const sameKind = extra.target === skill.target;
    applySkill(ctx, actor, { ...extra, also: undefined }, sameKind ? hitId : targetId, { isCounter: opts.isCounter, noCover: sameKind, isExtra: true });
  }
}

// 継続ダメージ1つ分を与える(ターンの終わりと触媒で共用)。dotsAfter は表示用の、このあとの一覧
function dotTick(ctx, u, d, dotsAfter) {
  const mult = u.trait === 'tough' ? BALANCE.toughRatio : 1;
  const amount = Math.max(1, Math.round(d.dmg * mult));
  ctx.events.push({ type: 'dot', unit: u.id, kind: d.kind, amount, hp: Math.max(0, u.hp - amount), dots: dotsAfter });
  const dealt = Math.min(u.hp, amount);
  applyHpLoss(ctx, u, amount);
  if (d.kind === 'devour') {   // 食撃: 与えたぶん、かけた人が回復する
    const from = ctx.state.units.find(x => x.id === d.from);
    if (from) healUnit(ctx, from, dealt);
  }
}

// ターン終了: 継続ダメージ(残り −1。浄化の味方がいればもう −1)→ 再生 → MP 回復 → バフ/デバフの残り −1 → 構えを解く
export function endOfTurn(ctx) {
  const { state } = ctx;
  for (const u of state.units) {
    if (u.alive && u.dots.length) {
      const cleanse = aliveUnits(state, u.side).some(x => x.trait === 'cleanse') ? 1 : 0;
      const rest = u.dots.map(d => ({ ...d, turns: d.turns - 1 - cleanse })).filter(d => d.turns > 0);
      for (const d of u.dots) {
        if (!u.alive) break;
        dotTick(ctx, u, d, rest);
      }
      u.dots = rest;
    }
    if (u.alive) {
      const mp = Math.min(u.stats.mp, u.mp + (u.trait2 === 'mpRegen' ? BALANCE.mpRegenTrait : BALANCE.mpRegen));
      if (mp !== u.mp) {
        if (u.trait2 === 'mpRegen') ctx.events.push({ type: 'trait', unit: u.id, trait: 'mpRegen' });
        u.mp = mp; ctx.events.push({ type: 'mp', unit: u.id, mp });
      }
    }
    if (u.alive && u.trait === 'regen') healUnit(ctx, u, u.stats.hp * BALANCE.regenRatio);   // 毎ターン出るので特性の行は出さない
    u.mods = u.mods.map(m => ({ ...m, turns: m.turns - 1 })).filter(m => m.turns > 0);
    if (u.healBlock > 0) u.healBlock -= 1;
    u.guarding = false;
    u.guardMult = 1;
    u.guardWide = false;
    u.countering = false;
    u.takenSingle = 0;
  }
}
