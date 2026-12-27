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
    if (!t.alive) continue;   // 倒れた敵のマーキングは数えない(2026-12-27)
    for (const m of t.marks ?? []) {
      if (m.owner !== owner.id) continue;
      m.keep = true;
      count++;
    }
  }
  ctx.events.push({ type: 'rage', unit: owner.id, stats: { ...owner.stats }, hp: owner.hp, mp: owner.mp });
  if (count) ctx.events.push({ type: 'keepsake', owner: owner.id, count });
}

export function hitDog(ctx, actor, owner, power, opts = {}) {
  if (!dogAlive(owner)) return;
  const mult = (opts.mult ?? 1) * lateMultiplier(ctx.state.turn);
  // アレンは状態異常を受けないので、まつむらにかかった強化・弱体・索敵は関係なく、もとの防御で受ける(2026-12-26)
  const dog = { ...owner, mods: [], spots: undefined, rage: false };
  // ゴールデンタイム(アレンの攻撃)は、アレンとして攻める(持ち主に付いた索敵は効かない。2026-12-27)
  const { amount, crit } = calcDamage(opts.asAllen ? allenAttacker(actor) : actor, dog, power, ctx.rng, { ...opts, mult });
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

export const chase = (ctx, actor, t) => chaseAll(ctx, actor, [t]);

// まとめて追撃(2026-12-26 ユーザー指示): マーキングのある敵全員に1回目を同時に入れ、2つ目のマーキングがある敵には続けて2回目…
// 1回ごとに、追撃の知らせを全員ぶん出してから、ダメージを入れる。targets に同じ敵が何度あれば、その回数ぶん
export function chaseAll(ctx, actor, targets) {
  const owners = ctx.state.units.filter(o => o.side === actor.side && dogAlive(o));
  const queue = new Map();   // 敵 → 追撃する持ち主の列
  for (const t of targets) {
    if (!t.marks?.length) continue;
    const list = queue.get(t) ?? [];
    for (const owner of owners) for (const m of t.marks) if (m.owner === owner.id) list.push(owner);
    if (list.length) queue.set(t, list);
  }
  for (let k = 0; ; k++) {
    const round = [...queue].filter(([t, list]) => t.alive && list[k] && dogAlive(list[k])).map(([t, list]) => [t, list[k]]);
    if (!round.length) return;
    for (const [t, owner] of round) ctx.events.push({ type: 'chase', owner: owner.id, target: t.id });
    for (const [t, owner] of round) {
      if (!dogAlive(owner) || !t.alive) continue;   // 途中でアレンが倒れたら(再配達など)残りは追撃しない(2026-12-26)
      const mult = BALANCE.dog.stayMult ** owner.stay * lateMultiplier(ctx.state.turn);
      const { amount, crit } = calcDamage(allenAttacker(owner), t, BALANCE.dog.chasePower, ctx.rng, { mult });
      applyDamage(ctx, owner, t, amount, crit);
    }
  }
}

// アレンの攻撃: まつむらの攻撃 × まての倍率(アンカーの倍率 extra も乗る)。かばう・反撃は起きない
// アレンが攻めるときの能力: 持ち主の今の攻撃・集中(強化・弱体は乗る)。持ち主に付いた索敵はアレンには効かない(2026-12-26 ユーザー指示)
export const allenAttacker = owner => ({ ...owner, spots: undefined });

export function dogStrike(ctx, owner, t, power, extra = 1) {
  const mult = extra * BALANCE.dog.stayMult ** owner.stay * lateMultiplier(ctx.state.turn);
  const { amount, crit } = calcDamage(allenAttacker(owner), t, power, ctx.rng, { mult });
  return { killed: applyDamage(ctx, owner, t, amount, crit), crit };
}

