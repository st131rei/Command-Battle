import { BALANCE } from '../data/balance.js';
import { calcDamage } from './damage.js';
import { applyDamage, addGauge, lateMultiplier } from './effects.js';

export const canTargetDog = skill => skill.target === 'enemy' && skill.power > 0 && ['attack', 'poison'].includes(skill.kind);
export const dogId = owner => owner.id + ':dog';
export const dogOwner = (state, id) => state.units.find(u => u.dog && dogId(u) === id) ?? null;
export const dogAlive = u => !!(u?.alive && u.dog?.alive && !u.rage);

export function dogFaint(ctx, owner, follow) {
  owner.dog.hp = 0;
  owner.dog.alive = false;
  ctx.events.push({ type: 'dogFaint', owner: owner.id, follow });
  if (!follow && owner.alive) enterRage(ctx, owner);
}

export function enterRage(ctx, owner) {
  owner.rage = true;
  const k = BALANCE.dog.rageStat;
  owner.stats = { ...owner.stats, hp: Math.round(owner.stats.hp * k), mp: Math.round(owner.stats.mp * k) };
  owner.hp = Math.round(owner.hp * k);
  owner.mp = Math.round(owner.mp * k);
  let count = 0;
  for (const t of ctx.state.units) {
    for (const m of t.marks ?? []) {
      if (m.owner !== owner.id) continue;
      m.keep = true;
      count++;
    }
  }
  ctx.events.push({ type: 'rage', unit: owner.id });
  if (count) ctx.events.push({ type: 'keepsake', owner: owner.id, count });
}

export function hitDog(ctx, actor, owner, power, opts = {}) {
  if (!dogAlive(owner)) return;
  const mult = (opts.mult ?? 1) * lateMultiplier(ctx.state.turn);
  const { amount, crit } = calcDamage(actor, owner, power, ctx.rng, { ...opts, mult });
  const hp = owner.dog.hp = Math.max(0, owner.dog.hp - amount);
  ctx.events.push({ type: 'dogDamage', actor: actor.id, owner: owner.id, amount, crit, hp });
  if (!hp) {
    dogFaint(ctx, owner, false);
    addGauge(ctx, actor, BALANCE.gauge.kill);
  }
}

export function healDog(ctx, owner, ratio) {
  if (!dogAlive(owner)) return;
  const d = owner.dog;
  const amount = Math.min(d.max - d.hp, Math.round(d.max * ratio));
  d.hp += amount;
  if (amount) ctx.events.push({ type: 'dogHeal', owner: owner.id, amount, hp: d.hp });
}

export function addMark(ctx, owner, t, turns) {
  if (!dogAlive(owner)) return;
  t.marks ??= [];
  t.marks.push({ owner: owner.id, turns });
  const count = t.marks.filter(m => m.owner === owner.id).length;
  ctx.events.push({ type: 'mark', unit: t.id, owner: owner.id, count, turns });
}

// budget: 必殺技のときだけ { left: 1 }。必殺技1回での追撃は合わせて1回まで(2026-12-25 ユーザー指示)
export function chase(ctx, actor, t, budget) {
  if (!t.marks?.length) return;
  for (const owner of ctx.state.units) {
    if (owner.side !== actor.side || !dogAlive(owner)) continue;
    const mult = BALANCE.dog.stayMult ** owner.stay * lateMultiplier(ctx.state.turn);
    for (const mark of t.marks) {
      if (!t.alive) return;
      if (mark.owner !== owner.id) continue;
      if (budget && budget.left <= 0) return;
      if (budget) budget.left -= 1;
      ctx.events.push({ type: 'chase', owner: owner.id, target: t.id });
      const { amount, crit } = calcDamage(owner, t, BALANCE.dog.chasePower, ctx.rng, { mult });
      applyDamage(ctx, owner, t, amount, crit);
    }
  }
}

// アレンの攻撃: まつむらの攻撃 × まての倍率。かばう・反撃は起きない
export function dogStrike(ctx, owner, t, power) {
  const mult = BALANCE.dog.stayMult ** owner.stay * lateMultiplier(ctx.state.turn);
  const { amount, crit } = calcDamage(owner, t, power, ctx.rng, { mult });
  return { killed: applyDamage(ctx, owner, t, amount, crit), crit };
}

// 取ってこい! の2ヒット目
export function fetchHit(ctx, owner, t) {
  if (!dogAlive(owner)) return;
  ctx.events.push({ type: 'fetch', owner: owner.id, target: t.id });
  dogStrike(ctx, owner, t, BALANCE.dog.fetchPower);
}
