import { addSpots, banSkill, spotCount } from './spot.js';
import { canTargetDog, dogAlive, dogId, dogOwner, addMark, chase, chaseAll, dogStrike, dogFaint, healDog, hitDog, stayMult } from './dog.js';
import { BALANCE } from '../data/balance.js';
import { CHARACTERS } from '../data/characters.js';
import { pick } from './rng.js';
import { getUnit, downAllies, aliveUnits, enemySide } from './state.js';
import { damageTaken, effectiveStat, strike, lateMultiplier, isBuff, isDebuff } from './damage.js';
import { tryRevive, blocksPoison, rollCounterTrait } from './traits.js';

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

function loseHp(ctx, unit, amount) {
  // みんなで倒すレイド: 実際に削った量を数える(回復で HP が戻っても、与えたダメージは消えない。2026-12-25 レビュー)
  const before = unit.lost || 0;
  if (ctx.state.exposedTake) unit.lost = before + Math.min(unit.hp, amount);
  unit.hp = Math.max(0, unit.hp - amount);
}

function applyHpLoss(ctx, unit, amount) {
  loseHp(ctx, unit, amount);
  if (unit.hp > 0) return false;
  if (tryRevive(ctx, unit)) {
    // 忠犬(2026-12-26 ユーザー指示): 代わりにアレンが戦闘不能になる(まつむらは逆鱗モードへ)
    if (unit.trait === 'loyalDog' && unit.dog?.alive) dogFaint(ctx, unit, false);
    return false;
  }
  unit.alive = false;
  if (unit.dog?.alive) dogFaint(ctx, unit, true);
  ctx.events.push({ type: 'faint', unit: unit.id });
  const { state } = ctx;
  if (state.exposedTake) exposeBoss(ctx, unit);
  if (state.parcels?.length) {
    state.parcels = state.parcels.filter(p => p.to !== unit.id);
    if (unit.trait === 'redeliver') deliverParcels(ctx, p => p.from === unit.id);
  }
  return true;
}

// レイド: 子分が全員倒れたら、ボスが無防備(受けるダメージ ×exposedTake。そのバトルの終わりまで)
function exposeBoss(ctx, fallen) {
  const { state } = ctx;
  if (fallen.side !== 'B') return;
  const foes = state.units.filter(u => u.side === 'B');
  const boss = foes.find(u => CHARACTERS[u.charId]?.boss);
  const minions = foes.filter(u => u !== boss);
  if (!boss || !boss.alive || boss.exposed || !minions.length || minions.some(u => u.alive)) return;
  boss.exposed = true;
  boss.exposedTake = state.exposedTake;
  ctx.events.push({ type: 'exposed', unit: boss.id });
}

// 再配達が連鎖することがあるので、残っている荷物から1個ずつ取り出す
function deliverParcels(ctx, match) {
  const { state } = ctx;
  while (state.parcels?.length) {
    const i = state.parcels.findIndex(match);
    if (i < 0) return;
    const [{ from, to, power }] = state.parcels.splice(i, 1);
    const target = getUnit(state, to);
    if (!target.alive) continue;
    ctx.events.push({ type: 'deliver', actor: from, target: to });
    dealDamage(ctx, getUnit(state, from), target, power);
  }
}

export { lateMultiplier };

// ユニットへの攻撃1回: 計算して反映する。as: 計算に使う攻める側の能力(アレンの攻撃は allenAttacker)。倒したら killed
export function strikeUnit(ctx, actor, target, power, pre = 1, { as = actor, pierce } = {}) {
  const { amount, crit } = strike(ctx, as, target, power, target.finePlay ? pre * BALANCE.finePlayTake : pre, pierce);
  return { amount, killed: applyDamage(ctx, actor, target, amount, crit), crit };
}

// キャラの攻撃: 倍率はアンカーなど(mult)× かばったキャラの被ダメ倍率(takeMult)
const dealDamage = (ctx, actor, target, power, opts = {}) =>
  strikeUnit(ctx, actor, target, power, (opts.mult ?? 1) * (opts.takeMult ?? 1), { pierce: opts.pierce });

// 計算済みの攻撃ダメージを反映する。継続ダメージは受取拒否に含めない
export function applyDamage(ctx, actor, target, amount, crit) {
  if (target.trait2 === 'fielder' && actor.side !== target.side) target.hitsTaken = (target.hitsTaken ?? 0) + 1;
  if (target.takenThisTurn !== undefined) target.takenThisTurn += amount;
  ctx.events.push({ type: 'damage', actor: actor.id, target: target.id, amount, crit, hp: Math.max(0, target.hp - amount) });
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
    case 'allyDown': return downAllies(state, actor.side).filter(u => u.id === targetId);
    case 'allyAll': return aliveUnits(state, actor.side);
    case 'self': return [actor];
    default: return state.units.filter(u => u.id === targetId && u.alive);
  }
}

// 単体の攻撃を代わりに受ける、target の味方のかばうの構えのキャラ(死ぬ気でかばうも)。いなければ null
export const coverGuard = (state, target) => aliveUnits(state, target.side).find(u => u.id !== target.id && u.guarding) ?? null;

// 単体の攻撃(attack / poison / refuse)は、相手側にかばうの構えの味方がいればそちらが受ける
function coverTarget(ctx, actor, skill, target) {
  if (skill.target !== 'enemy' || !['attack', 'poison', 'refuse'].includes(skill.kind)) return target;
  const guard = coverGuard(ctx.state, target);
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
  const mod = { stat: skill.stat, mult: skill.mult, turns: skill.turns };
  if (skill.modName) mod.modName = skill.modName;
  // 被ダメ軽減は重ねずに1つにまとめる(強いほうの倍率・長いほうの残りターン。2027-01-03)
  const had = mod.stat === 'cut' && unit.mods.find(m => m.stat === 'cut');
  if (had) {
    had.mult = Math.min(had.mult, mod.mult);
    had.turns = Math.max(had.turns, mod.turns);
  } else unit.mods.push(mod);
  ctx.events.push({ type: 'mod', unit: unit.id, ...(had || mod) });
}

// 盗塁の受け手: 自分以外で攻撃が最も高い味方。このターンにもう動き終わっていたら残りターンを1つ足す
// (速さに関係なく、使えるターン数が同じになる。2027-01-01)。ほかに味方がいなければ自分
function stealRecipient(ctx, actor) {
  const unit = aliveUnits(ctx.state, actor.side).filter(a => a !== actor)
    .reduce((b, a) => (!b || effectiveStat(a, 'atk') > effectiveStat(b, 'atk') ? a : b), null);
  if (!unit) return { unit: actor, extra: 0 };
  return { unit, extra: (ctx.left?.[unit.id] ?? 0) > 0 ? 0 : 1 };
}

function passTo(ctx, actor, mod) {
  const { unit, extra } = stealRecipient(ctx, actor);
  addMod(ctx, unit, { ...mod, turns: mod.turns + extra });
}

function advance(ctx, actor) {
  passTo(ctx, actor, { stat: 'atk', mult: BALANCE.advanceMult, turns: BALANCE.advanceTurns });
}

// 継続ダメージの一覧(表示・イベント用のコピー)
const dotsOf = unit => unit.dots.map(d => ({ ...d }));

// HP を回復する(最大 HP まで)。倒れていれば何もしない。回復無効化と逆鱗モード(2026-12-25)は回復しない
function healUnit(ctx, unit, amount) {
  if (!unit.alive) return;
  if (unit.healBlock > 0 || unit.rage) { ctx.events.push({ type: 'healBlocked', unit: unit.id }); return; }   // 回復無効化
  const v = Math.min(unit.stats.hp, unit.hp + Math.max(0, Math.round(amount)));
  if (v === unit.hp) return;
  ctx.events.push({ type: 'heal', unit: unit.id, amount: v - unit.hp, hp: v });
  unit.hp = v;
}

// 弱点を突いたか(必殺技・単体攻撃・全体攻撃。会心と継続ダメージの弱点は別の所で見る)
const weakTo = (t, { ult, target }) => (ult && t.weakness === '必殺技') ||
  (target === 'enemy' && t.weakness === '単体攻撃') ||
  (target === 'enemyAll' && t.weakness === '全体攻撃');

// 技の種類ごとの効果(t: 実際に受ける相手。hit: ダメージの倍率など。opts: applySkill に渡されたもの)
function skillDamage(ctx, actor, t, skill, hit) {
  if (skill.target === 'enemyAll' && t.trait2 === 'fielder') hit.takeMult = (hit.takeMult ?? 1) * BALANCE.fielderTake;
  if (weakTo(t, { ult: hit.ult, target: skill.target })) hit.mult = (hit.mult ?? 1) * BALANCE.raid.weakness;
  if (skill.dogHit) {   // アレンの攻撃(ゴールデンタイム): 会心のたびにマーキング
    // アンカーで最後に撃てば1.5倍(2026-12-26)。死ぬ気でかばうで受けたら被ダメ倍率も(2026-12-28)
    const { killed, crit } = dogStrike(ctx, actor, t, skill.power, (hit.mult ?? 1) * (hit.takeMult ?? 1));
    if (killed) return;
    if (hit.chaseLater) hit.chaseLater.add(t);
    else chase(ctx, actor, t);
    // 会心のマーキングは、このヒットを全員に当て終わってから(2026-12-26 ユーザー指示: 演出をまとめて速く)
    if (t.alive && crit && skill.markOnCrit) (hit.critMarks ? hit.critMarks.push(t) : addMark(ctx, actor, t, skill.markOnCrit));
    return;
  }
  if (skill.keepsake) {
    const n = t.marks?.filter(m => m.keep && m.owner === actor.id).length ?? 0;
    hit.mult = (hit.mult ?? 1) * BALANCE.dog.keepsakeMult ** n;
  }
  if (skill.markFirst) addMark(ctx, actor, t, BALANCE.dog.markTurns);   // 取ってこい!: 先にマーキング(2026-12-26)
  // 全体技の索敵は、先に全員へまとめて付けてある(applySkill。2026-12-26 ユーザー指示: スピード感)
  const given = hit.spotsFirst;
  if (skill.perSpot && !given) addSpots(ctx, t, skill.spots);
  const power = skill.perSpot ? skill.power * spotCount(t) : skill.power + (skill.spotBonus ?? 0) * spotCount(t);
  const { killed, crit } = dealDamage(ctx, actor, t, power, hit);
  if (skill.spots && !skill.perSpot && !given) addSpots(ctx, t, skill.spots);
  // 聖なる光の2回目も同じ技なので追撃する(2026-12-27 ユーザー指示)
  if (killed || hit.isExtra || hit.isCounter) return;
  // かばわれたら、受けたキャラのマーキングで追撃(2026-12-26 ユーザー指示)
  if (hit.chaseLater) hit.chaseLater.add(t);   // 必殺技・全体攻撃: 当て終わってからまとめて追撃
  else chase(ctx, actor, t);
  if (t.alive && (skill.mark || (crit && skill.markOnCrit))) {
    addMark(ctx, actor, t, skill.markOnCrit ?? BALANCE.dog.markTurns);
  }
}

const EFFECTS = {
  stay(ctx, actor) {
    actor.stay += 1;
    actor.fetch = 2;   // このターンの終わりに1へ。次のターンだけ技2が取ってこい!
    ctx.events.push({ type: 'stay', unit: actor.id, count: actor.stay });
  },
  mpDrain(ctx, actor, t, skill) {
    const drain = Math.min(t.mp, skill.amount);
    t.mp -= drain;
    ctx.events.push({ type: 'mp', unit: t.id, mp: t.mp, drain });
  },
  lottery(ctx, actor, t, skill) {
    const [first, second] = skill.odds;
    const roll = ctx.rng();
    const prize = roll < first ? 1 : roll < first + second ? 2 : 3;
    ctx.events.push({ type: 'lottery', unit: t.id, prize });
    if (prize === 1) addGauge(ctx, t, t.gaugeMax);
    else if (prize === 2) addMod(ctx, t, { stat: 'atk', mult: 1.3, turns: 2 });
    else healUnit(ctx, t, t.stats.hp * 0.15);
  },
  refuse(ctx, actor, t, skill, hit, opts) {
    const take = (t.raidTake ? damageTaken(t) : 1) * (t.finePlay ? BALANCE.finePlayTake : 1);
    const weak = weakTo(t, { ult: opts.ult, target: 'enemy' });   // はね返しは技の的に関係なく単体攻撃あつかい
    const amount = Math.round((actor.takenThisTurn ?? 0) * take * (weak ? BALANCE.raid.weakness : 1) * skill.ratio * (opts.mult ?? 1) * (hit.takeMult ?? 1));   // かばった人は被ダメ倍率も(2026-12-26)
    const mods = actor.mods.filter(m => isDebuff(m));
    const healBlock = actor.healBlock;
    if (!amount && !mods.length && !healBlock && !actor.dots.length) {
      ctx.events.push({ type: 'noEffect', actor: actor.id });
      return;
    }
    const dots = actor.dots.filter(d => d.kind !== 'poison' || !blocksPoison(ctx, t))
      .map(d => d.kind === 'devour' ? { ...d, from: actor.id } : d);
    actor.mods = actor.mods.filter(m => !isDebuff(m));
    actor.healBlock = 0;
    if (actor.addicted) actor.addicted = false;
    actor.dots = [];
    t.mods.push(...mods);
    t.healBlock = Math.max(t.healBlock, healBlock);
    t.dots.push(...dots);
    ctx.events.push({ type: 'refuse', actor: actor.id, target: t.id, amount, moved: { mods, healBlock, dots } });
    if (amount) applyDamage(ctx, actor, t, amount, false);
    if (amount) maybeCounter(ctx, actor, t, skill, opts);   // ダメージを返さなかったら反撃されない(2026-12-26)
  },
  parcel(ctx, actor, t, skill, hit, opts) {
    const delay = opts.delay ?? 2;
    const due = ctx.state.turn + delay;
    ctx.state.parcels ??= [];
    ctx.state.parcels.push({ from: actor.id, to: t.id, power: skill.powers[delay], due });
    ctx.events.push({ type: 'parcel', actor: actor.id, target: t.id, delay, due });
  },
  finePlay(ctx, actor, t) {
    actor.finePlayUses = (actor.finePlayUses ?? 0) + 1;
    t.finePlay = true;
    ctx.events.push({ type: 'stance', unit: t.id, stance: 'finePlay' });
  },
  attack(ctx, actor, t, skill, hit, opts) {
    if (skill.stealOne && t.mods.some(m => isBuff(m))) return EFFECTS.stealBuffs(ctx, actor, t, skill);
    skillDamage(ctx, actor, t, skill, hit);
    if (skill.stealOne) advance(ctx, actor);
    if (!skill.dogHit) maybeCounter(ctx, actor, t, skill, opts);
  },
  // 継続ダメージ(毒・打撲・電気・食撃・やけど)。skill.dot が種類(省略時は毒)
  poison(ctx, actor, t, skill, hit, opts) {
    if (skill.power) skillDamage(ctx, actor, t, skill, hit);
    const kind = skill.dot || 'poison';
    if (t.alive && !(kind === 'poison' && blocksPoison(ctx, t))) {
      if (skill.sure || ctx.rng() < statusChance(actor, t, skill.chance)) addDot(ctx, actor, t, kind, skill.turns);
      else ctx.events.push({ type: 'miss', actor: actor.id, target: t.id });
    }
    if (skill.power) maybeCounter(ctx, actor, t, skill, opts);
  },
  ban(ctx, actor, t, skill, hit, opts) {
    banSkill(ctx, actor, t, opts.ban, opts.banSkill);
    addSpots(ctx, t, skill.spots);
  },
  dispel(ctx, actor, t) {
    const buffs = t.mods.filter(m => isBuff(m));
    if (!buffs.length) return;
    const removed = pick(ctx.rng, buffs);
    t.mods.splice(t.mods.indexOf(removed), 1);
    ctx.events.push({ type: 'dispel', unit: t.id, mods: [...t.mods] });
  },
  stealBuffs(ctx, actor, t, skill) {
    const buffs = t.mods.filter(m => isBuff(m));
    if (!buffs.length) { ctx.events.push({ type: 'noEffect', actor: actor.id }); return; }
    const stolen = skill.stealOne ? [pick(ctx.rng, buffs)] : buffs;
    t.mods = t.mods.filter(m => !stolen.includes(m));
    ctx.events.push({ type: 'stealBuffs', one: skill.stealOne, unit: t.id, actor: actor.id, mods: [...t.mods] });
    for (const buff of stolen) skill.stealOne ? passTo(ctx, actor, buff) : addMod(ctx, actor, buff);
  },
  revive(ctx, actor, t, skill) {
    // 倒れる前の継続ダメージ・強化・弱体は消して蘇らせる(蘇った直後に前の毒で削られないように)
    t.alive = true;
    t.hp = Math.ceil(t.stats.hp * skill.ratio);
    t.dots = [];
    t.mods = [];
    // 索敵・マーキング・BAN・回復無効・カフェイン中毒も消す(倒れる前の状態を持ち越さない。2026-12-26)
    delete t.spots; delete t.marks; delete t.ban;
    t.healBlock = 0; t.addicted = false; t.caffeine = 0;
    // かばう・反撃の構えも解く(倒れる前の構えで、蘇ったそのターンにかばわない。2026-12-27)
    t.guarding = false; t.guardMult = 1; t.guardWide = false; t.countering = false;
    delete t.finePlay;
    ctx.events.push({ type: 'revive', unit: t.id, hp: t.hp });
  },
  buff(ctx, actor, t, skill) {
    addMod(ctx, t, skill);
  },
  debuff(ctx, actor, t, skill) {
    if (skill.sure || ctx.rng() < statusChance(actor, t, skill.chance)) addMod(ctx, t, skill);
    else ctx.events.push({ type: 'miss', actor: actor.id, target: t.id });
  },
  guard(ctx, actor, t, skill) {
    t.guarding = true;
    t.guardMult = skill.takeMult ?? 1;
    t.guardWide = !!skill.wide;   // 死ぬ気でかばう: 全体攻撃もかばう
    ctx.events.push({ type: 'stance', unit: t.id, stance: 'guard' });
  },
  counter(ctx, actor, t) {
    t.countering = true;
    ctx.events.push({ type: 'stance', unit: t.id, stance: 'counter' });
  },
  gauge(ctx, actor, t, skill) {
    addGauge(ctx, t, skill.amount);
  },
  // MP を回復する
  mp(ctx, actor, t, skill) {
    const v = Math.min(t.stats.mp, t.mp + skill.amount);
    if (v !== t.mp) { t.mp = v; ctx.events.push({ type: 'mp', unit: t.id, mp: v, gain: true }); }
  },
  // 回復無効化(必ず付く。長いほうを残す)
  healBlock(ctx, actor, t, skill) {
    t.healBlock = Math.max(t.healBlock, skill.turns);
    ctx.events.push({ type: 'status', unit: t.id, status: 'healBlock', turns: t.healBlock });
  },
  // 触媒: かかっている継続ダメージを、その場でもう1回分(残りターンは減らない)
  catalyst(ctx, actor, t) {
    if (!t.dots.length) { ctx.events.push({ type: 'noEffect', actor: actor.id }); return; }
    const now = dotsOf(t);
    for (const d of [...t.dots]) { if (!t.alive) break; dotTick(ctx, t, d, now); }
  },
  // 劇薬: 継続ダメージの残り +amount ターン
  extendDots(ctx, actor, t, skill) {
    if (!t.dots.length) return;
    t.dots = t.dots.map(d => ({ ...d, turns: d.turns + skill.amount }));
    ctx.events.push({ type: 'extend', unit: t.id, dots: dotsOf(t) });
  },
  heal(ctx, actor, t, skill) {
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
    if (skill.target === 'allyAll') healDog(ctx, t, skill.ratio);
  },
};

// かばうの構えの味方が、アレンへの攻撃を代わりに受ける(2026-12-26 ユーザー指示)。全体攻撃は死ぬ気でかばうだけ
function coverDog(ctx, actor, skill, owner, opts, announce) {
  const guard = aliveUnits(ctx.state, owner.side).find(u => u.guarding && (skill.target === 'enemy' || u.guardWide));
  if (!guard) return null;
  if (announce) ctx.events.push({ type: 'cover', guard: guard.id, for: dogId(owner) });
  EFFECTS[skill.kind](ctx, actor, guard, skill, { ...opts, takeMult: guard.guardMult, pierce: skill.pierce }, opts);
  return guard;
}

function applyHit(ctx, actor, skill, targetId, opts) {
  if (!opts.isExtra && canTargetDog(skill)) {
    const owner = dogOwner(ctx.state, targetId);
    if (owner && owner.side !== actor.side) {
      if (!dogAlive(owner)) return targetId;
      const guard = coverDog(ctx, actor, skill, owner, opts, true);
      if (guard) return guard.id;
      hitDog(ctx, actor, owner, skill.power, { ...opts, pierce: skill.pierce });
      if (skill.stealOne) advance(ctx, actor);
      return targetId;
    }
  }
  let hitId = targetId;   // 単体技で実際に当たった相手(かばわれたらかばったキャラ)
  const critMarks = skill.dogHit && skill.markOnCrit ? [] : null;
  for (const t0 of targetsOf(ctx, actor, skill, targetId)) {
    if (skill.dogHit && !dogAlive(actor)) break;
    if ((!t0.alive && skill.target !== 'allyDown') || !actor.alive) continue;
    // 全体攻撃の追加効果は、本体を実際に受けたキャラへ(途中でかばったキャラが倒れても、守られた味方には流さない)
    const took = opts.wideExtra?.get(t0);
    if (took && !took.alive) continue;
    // ゴールデンタイム(アレンの全体攻撃)も、ほかの全体攻撃と同じく死ぬ気でかばうだけがかばう(2026-12-28 ユーザー指示)
    const t = took ?? (skill.target === 'enemyAll' ? wideCover(ctx, skill, t0, !opts.isExtra) : opts.noCover ? t0 : coverTarget(ctx, actor, skill, t0));
    if (opts.recipients && !opts.recipients.has(t0)) opts.recipients.set(t0, t);
    if (skill.target === 'enemy' || skill.target === 'ally') hitId = t.id;
    // かばった相手が受けるダメージの倍率(かばう SSR は 1.3、死ぬ気でかばうは 1.2)
    const takeMult = t !== t0 ? t.guardMult : 1;
    const hit = { ...opts, takeMult, pierce: skill.pierce, critMarks };
    if (Object.hasOwn(EFFECTS, skill.kind)) EFFECTS[skill.kind](ctx, actor, t, skill, hit, opts);   // 知らない種類は何もしない
  }
  for (const t of critMarks ?? []) if (t.alive) addMark(ctx, actor, t, skill.markOnCrit);
  // 追加効果: 本体のあとに、同じ対象指定で順に(アンカーの倍率などは本体だけ)
  if (actor.alive && !opts.isExtra && skill.target === 'enemyAll' && skill.power && ['attack', 'poison'].includes(skill.kind)) {
    for (const owner of aliveUnits(ctx.state, enemySide(actor.side))) {
      // 途中で攻撃した側が倒れたら(再配達など)、残りのアレンには当てない(2026-12-27)
      if (!actor.alive || (skill.dogHit && !dogAlive(actor))) break;
      // 死ぬ気でかばうなら、ゴールデンタイムも敵のアレンへの分をかばう(2026-12-28 ユーザー指示)。ゴールデンタイムにはまての倍率が乗る(2026-12-26)
      if (!dogAlive(owner) || coverDog(ctx, actor, skill, owner, opts, true)) continue;
      const mult = (opts.mult ?? 1) * (skill.dogHit ? stayMult(actor) : 1);
      hitDog(ctx, actor, owner, skill.power, { ...opts, mult, pierce: skill.pierce, asAllen: !!skill.dogHit });
    }
  }
  return hitId;
}

// あとでまとめて追撃する相手の列。once: 同じ相手は1回だけ並べる
const later = once => ({ list: [], add(t) { if (!once || !this.list.includes(t)) this.list.push(t); } });

export function applySkill(ctx, actor, skill, targetId, opts = {}) {
  if (skill.wall) skill = { ...skill, hits: Math.min(BALANCE.wallMaxHits, (actor.lastHits ?? 0) + 1) };
  if (skill.homeRun && actor.hp <= actor.stats.hp * BALANCE.homeRunHp) skill = { ...skill, power: BALANCE.homeRunPower };
  // 必殺技と全体攻撃(2026-12-25 ユーザー指示): 当てている途中では追撃せず、当て終わってからまとめて追撃する
  // 必殺技は当たった敵ごとにマーキングの数だけ(ヒット数は数えない)。必殺技でない全体攻撃は当たった回数 × マーキングの数
  const chaseLater = (opts.ult || skill.target === 'enemyAll') && !opts.chaseLater ? later(opts.ult) : null;
  if (chaseLater) opts = { ...opts, chaseLater };
  // 全体攻撃: 敵ごとに本体を実際に受けたキャラ(死ぬ気でかばうなら、かばったキャラ)を覚え、追加効果をそちらへ(2026-12-26)
  const wide = !opts.isExtra && skill.target === 'enemyAll' && ['attack', 'poison'].includes(skill.kind) && !!skill.power;
  const recipients = wide ? new Map() : null;
  if (recipients) opts = { ...opts, recipients };
  // 全体技の索敵: 先に全員(かばわれるなら、かばうキャラ)へまとめて付けてから、まとめて攻撃する(2026-12-26 ユーザー指示: スピード感)
  if (skill.spots && skill.target === 'enemyAll' && !opts.spotsFirst) {
    const give = new Map();
    for (let i = 0; i < (skill.hits ?? 1); i++) {
      for (const t0 of targetsOf(ctx, actor, skill, targetId)) {
        if (!t0.alive) continue;
        const t = wideCover(ctx, skill, t0, false);
        give.set(t, (give.get(t) ?? 0) + skill.spots);
      }
    }
    for (const [t, n] of give) addSpots(ctx, t, n);
    opts = { ...opts, spotsFirst: true };
  }
  let hitId;
  // アレンの攻撃(ゴールデンタイム)は、途中でアレンが倒れたら残りを撃たない(2026-12-26)
  for (let i = 0; i < (skill.hits ?? 1) && actor.alive && (!skill.dogHit || dogAlive(actor)); i++) {
    hitId = applyHit(ctx, actor, skill, targetId, opts);
  }
  if (chaseLater?.list.length) chaseAll(ctx, actor, chaseLater.list);
  for (const extra of skill.also || []) {
    if (!actor.alive) break;
    // 本体と同じ種類の単体対象なら本体が実際に当たった相手へ(身代わりの判定はもうしない)
    const sameKind = extra.target === skill.target;
    // 全体攻撃の、敵全体への追加効果は種類を問わず、死ぬ気でかばうで代わりに受けたキャラへ
    const wideExtra = recipients && extra.target === 'enemyAll' ? recipients : null;
    applySkill(ctx, actor, { ...extra, also: undefined }, sameKind ? hitId : targetId, { isCounter: opts.isCounter, noCover: sameKind, isExtra: true, ...(wideExtra ? { wideExtra } : {}) });
  }
}

// 継続ダメージ1つ分を与える(ターンの終わりと触媒で共用)。dotsAfter は表示用の、このあとの一覧
// レイドの弱点「毒・やけど・電気」は、その種類の継続ダメージだけ(2026-12-31)
const dotAmount = (u, d) => Math.max(1, Math.round(d.dmg * (u.weakness && u.weakness === BALANCE.dots[d.kind]?.name ? BALANCE.raid.weakness : 1) * (u.trait === 'tough' ? BALANCE.toughRatio : 1) * damageTaken(u) + (u.raidTake ? 1e-9 : 0)));

function dotTick(ctx, u, d, dotsAfter) {
  const amount = dotAmount(u, d);
  ctx.events.push({ type: 'dot', unit: u.id, kind: d.kind, amount, hp: Math.max(0, u.hp - amount), dots: dotsAfter });
  const dealt = Math.min(u.hp, amount);
  applyHpLoss(ctx, u, amount);
  if (d.kind === 'devour') {   // 食撃: 与えたぶん、かけた人が回復する
    const from = ctx.state.units.find(x => x.id === d.from);
    if (from) healUnit(ctx, from, dealt);
  }
}

// ターン終了: 荷物 → 全員の継続ダメージ(残り −1。浄化の味方がいればもう −1)→ 全員の MP 回復・再生 → 全員の残りターン −1・構えを解く
// 段階ごとに全員を進める(1人ずつ全部進めると、途中の再配達などで A 側と B 側の結果が変わる。2026-12-26)
export function endOfTurn(ctx) {
  const { state } = ctx;
  deliverParcels(ctx, p => p.due === state.turn);
  // 継続ダメージは全員同時(2026-12-26): 全員の HP を減らしてから倒れる判定、そのあと食撃の回復。A 側から順だと左右で結果が変わる
  const ticks = [];
  for (const u of state.units) {
    if (u.alive && u.dots.length) {
      const cleanse = aliveUnits(state, u.side).some(x => x.trait === 'cleanse') ? 1 : 0;
      const rest = u.dots.map(d => ({ ...d, turns: d.turns - 1 - cleanse })).filter(d => d.turns > 0);
      for (const d of u.dots) ticks.push({ u, d, rest });
      u.dots = rest;
    }
  }
  for (const t of ticks) {
    const { u, d } = t;
    const amount = dotAmount(u, d);
    ctx.events.push({ type: 'dot', unit: u.id, kind: d.kind, amount, hp: Math.max(0, u.hp - amount), dots: t.rest });
    t.dealt = Math.min(u.hp, amount);
    loseHp(ctx, u, amount);
  }
  for (const u of state.units) if (u.alive && u.hp <= 0) applyHpLoss(ctx, u, 0);
  for (const { d, dealt } of ticks) {
    if (d.kind !== 'devour' || !dealt) continue;
    const from = state.units.find(x => x.id === d.from);
    if (from) healUnit(ctx, from, dealt);
  }
  for (const u of state.units) {
    if (u.alive) {
      const mp = Math.min(u.stats.mp, u.mp + (u.trait2 === 'mpRegen' ? BALANCE.mpRegenTrait : BALANCE.mpRegen));
      if (mp !== u.mp) {
        if (u.trait2 === 'mpRegen') ctx.events.push({ type: 'trait', unit: u.id, trait: 'mpRegen' });
        u.mp = mp; ctx.events.push({ type: 'mp', unit: u.id, mp });
      }
    }
    if (u.alive && u.trait === 'regen') healUnit(ctx, u, u.stats.hp * BALANCE.regenRatio);   // 毎ターン出るので特性の行は出さない
  }
  // 回診(2027-01-03): 回復できる味方(自分も)のうち HP の割合が一番低い味方(同じなら並び順で先)を、その味方の最大HP の roundsRatio 回復
  for (const u of state.units) {
    if (!u.alive || u.trait !== 'rounds') continue;
    const hurt = aliveUnits(state, u.side).filter(a => !a.rage && !(a.healBlock > 0) && a.hp < a.stats.hp)
      .reduce((b, a) => (!b || a.hp / a.stats.hp < b.hp / b.stats.hp ? a : b), null);
    if (hurt) healUnit(ctx, hurt, hurt.stats.hp * BALANCE.roundsRatio);
  }
  for (const u of state.units) {
    if (u.spots) u.spots = u.spots.filter(s => --s.turns > 0);
    if (u.ban && --u.ban.turns <= 0) delete u.ban;
    if (u.marks) u.marks = u.marks.filter(m => m.keep || --m.turns > 0);
    u.mods = u.mods.map(m => ({ ...m, turns: m.turns - 1 })).filter(m => m.turns > 0);
    if (u.healBlock > 0) u.healBlock -= 1;
    if (!u.healBlock && u.addicted) u.addicted = false;   // 回復無効が切れたらカフェイン中毒も終わる(2026-12-26)
    if (u.fetch > 0) u.fetch -= 1;
    if (u.finePlay) delete u.finePlay;
    if (u.trait2 === 'fielder') {
      u.lastHits = u.hitsTaken ?? 0;
      u.hitsTaken = 0;
    }
    u.guarding = false;
    u.guardMult = 1;
    u.guardWide = false;
    u.countering = false;
  }
}
