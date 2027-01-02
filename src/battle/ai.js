import { defaultBan, spotCount } from './spot.js';
import { canTargetDog, dogAlive, dogId } from './dog.js';
import { BALANCE } from '../data/balance.js';
import { getUnit, downAllies, aliveUnits, enemySide, skillsOf, canUseSkill } from './state.js';
import { isBuff, isDebuff } from './damage.js';

// CPU の技選び(CPU戦の相手・自動対戦)。
// smart: 0〜1。キャラごとに、この確率で「考えて選ぶ」。外れたら今までどおり(必殺技が撃てれば撃ち、使える技と対象をランダム)
export function cpuCommands(state, side, rng, { smart = 0 } = {}) {
  const cmds = {};
  for (const u of aliveUnits(state, side)) {
    cmds[u.id] = smart > 0 && rng() < smart ? thinkFor(state, u, rng) : randomFor(state, u, rng);
    const cmd = cmds[u.id];
    if (skillsOf(u)[cmd.skill].kind === 'ban' && cmd.target) cmd.ban = defaultBan(getUnit(state, cmd.target));
    if (skillsOf(u)[cmd.skill].kind === 'parcel') cmd.delay = 1 + Math.floor(rng() * 3);
  }
  const manager = state.managers?.[side];
  if (manager?.left > 0) {
    const allies = state.units.filter(u => u.side === side);
    const use = manager.id === 'fukase'
      ? allies.reduce((sum, u) => sum + u.hp, 0) * 2 < allies.reduce((sum, u) => sum + u.stats.hp, 0)
      : state.turn >= 2 && allies.some(u => u.alive && u.gauge >= u.gaugeMax);
    if (use && allies.some(u => u.alive)) cmds['M' + side] = {};
  }
  return cmds;
}

function buffTargets(state, u, sk) {
  if (!sk.stealOne && sk.kind !== 'stealBuffs' && sk.kind !== 'dispel' && !sk.also?.some(a => a.kind === 'dispel')) return [];
  return aliveUnits(state, enemySide(u.side)).filter(t => t.mods.some(m => isBuff(m)));
}

function usableSkills(state, u) {
  return [0, 1, 2].filter(k => {
    const sk = skillsOf(u)[k];
    if (!canUseSkill(u, k, state)) return false;
    // 強化解除が本体の技だけ、強化された敵がいるときに使う(追加効果の強化解除は、攻撃のついでなので問わない。2026-12-27)
    if (sk.kind === 'stealBuffs' || sk.kind === 'dispel') return buffTargets(state, u, sk).length > 0;
    if (sk.kind === 'heal' && sk.also?.some(a => a.kind === 'mp')) {
      return aliveUnits(state, u.side).some(t => t.hp < t.stats.hp || t.mp < t.stats.mp);
    }
    return true;
  });
}

function randomFor(state, u, rng) {
  const usable = usableSkills(state, u);
  const i = canUseSkill(u, 3, state) ? 3 : usable[Math.floor(rng() * usable.length)] ?? 0;
  const sk = skillsOf(u)[i];
  const buffs = buffTargets(state, u, sk);
  const pool = sk.target === 'allyDown' ? downAllies(state, u.side) : buffs.length ? buffs : sk.target === 'enemy' ? aliveUnits(state, enemySide(u.side)) : sk.target === 'ally' ? aliveUnits(state, u.side) : [];
  return { skill: i, target: pool.length ? pool[Math.floor(rng() * pool.length)].id : null };
}

const hpRate = x => x.hp / x.stats.hp;
const hasMod = (x, stat, up) => x.mods.some(m => m.stat === stat && (up ? isBuff(m) : isDebuff(m)));

// 考えて選ぶ: 技ごとに今の場面での値打ちを付けて、一番高いものを使う(少しだけ揺らす)
function thinkFor(state, u, rng) {
  const allies = aliveUnits(state, u.side), foes = aliveUnits(state, enemySide(u.side));
  const weakest = [...foes].sort((a, b) => a.hp - b.hp)[0];
  const healable = allies.filter(a => !a.rage);   // 逆鱗モードは回復を受けない
  const lowestHpRate = units => [...units].sort((a, b) => hpRate(a) - hpRate(b))[0];
  const protect = lowestHpRate(allies);
  const hurt = healable.length ? lowestHpRate(healable) : protect;
  // 触媒: 継続ダメージ(1ターン分の合計)が一番多い敵
  const dotSum = x => x.dots.reduce((a, d) => a + d.dmg, 0);
  const soaked = [...foes].sort((a, b) => dotSum(b) - dotSum(a))[0];
  const spotted = foes.reduce((a, b) => spotCount(a) >= spotCount(b) ? a : b, weakest);
  const threat = t => t.gauge / t.gaugeMax + Number(skillsOf(t).some(s => s.kind === 'heal')) - Number(!!t.ban);
  const target = sk => {
    if (sk.kind === 'finePlay') return protect.id;
    if (sk.spotBonus) return spotted?.id;
    if (sk.kind === 'ban') return [...foes].sort((a, b) => threat(b) - threat(a))[0]?.id;
    if (sk.target === 'allyDown') return downAllies(state, u.side)[0]?.id;
    const buffs = buffTargets(state, u, sk);
    if (buffs.length) return buffs[0].id;
    if (canTargetDog(sk)) {
      const owner = foes.find(dogAlive);
      if (owner && owner.dog.hp < weakest.hp && rng() < 0.35) return dogId(owner);
    }
    return (sk.kind === 'catalyst' ? soaked?.id ?? null : sk.target === 'enemy' ? weakest?.id ?? null : sk.target === 'ally' ? hurt?.id ?? null : null);
  };
  if (canUseSkill(u, 3, state)) return { skill: 3, target: target(skillsOf(u)[3]) };

  const value = sk => {
    const n = sk.target === 'enemyAll' ? foes.length : sk.target === 'allyAll' ? allies.length : 1;
    if (sk.spotBonus) return 120 + 25 * (spotted ? spotCount(spotted) : 0);
    if (sk.kind === 'ban') return foes.some(t => threat(t) >= 0.8) ? 190 : 100;
    if (sk.spots) return n >= 2 ? 150 : 35;
    switch (sk.kind) {
      case 'stealBuffs': case 'dispel': return 135;
      case 'stay': return state.turn <= 3 ? 125 : 40;
      case 'mpDrain': return foes.some(t => t.mp >= 15) ? 120 : 35;
      case 'parcel': return sk.powers[2];
      case 'finePlay': return hpRate(protect) < 0.5 ? 125 : 35;
      case 'attack':
        if (sk.wall) return sk.power * Math.min(BALANCE.wallMaxHits, (u.lastHits ?? 0) + 1);
        if (sk.stealOne) return buffTargets(state, u, sk).length ? 135 : sk.power + (allies.length > 1 ? BALANCE.advanceScore : 0);
        return (sk.power || 100) * (sk.target === 'enemyAll' ? 0.6 * n : 1) + (weakest && hpRate(weakest) < 0.3 ? 30 : 0);
      case 'poison': {
        const fresh = sk.target === 'enemy' ? !weakest?.dots.some(d => d.kind === (sk.dot || 'poison')) : true;
        return (sk.power || 0) + (fresh ? 70 : 20) * (sk.target === 'enemyAll' ? 0.7 * n : 1);
      }
      case 'heal': {
        const need = sk.target === 'allyAll' ? healable.filter(a => hpRate(a) < 0.6).length : hpRate(sk.target === 'self' ? u : hurt) < 0.5 ? 1 : 0;
        const dots = allies.some(a => a.dots.length) && sk.cure ? 40
          : sk.soften && allies.some(a => a.dots.some(d => BALANCE.softenKinds.includes(d.kind) && !d.halved)) ? 25 : 0;
        return need ? 90 + 40 * need + dots : dots ? 50 : 10;
      }
      case 'buff': {
        const who = sk.target === 'self' ? [u] : sk.target === 'ally' ? [hurt] : allies;
        return who.some(x => !hasMod(x, sk.stat, true)) ? 80 + 10 * n : 15;
      }
      case 'debuff': return foes.some(x => !hasMod(x, sk.stat, false)) ? 75 + 10 * n : 15;
      case 'healBlock': return foes.some(x => !x.healBlock) ? 70 : 10;
      case 'guard': {
        const base = allies.some(a => a !== u && hpRate(a) < 0.4) && hpRate(u) > 0.5 ? 95 : 20;
        // 死ぬ気でかばう: 相手に全体攻撃の技を持つキャラがいれば上げる
        const wideFoe = sk.wide && foes.some(f => skillsOf(f).some(x => x.target === 'enemyAll' && (x.kind === 'attack' || x.kind === 'poison')));
        return base + (wideFoe ? 20 : 0);
      }
      case 'catalyst': { const sum = soaked ? dotSum(soaked) : 0; return sum > 0 ? 60 + sum : 5; }
      case 'counter': return hpRate(u) > 0.5 ? 55 : 20;
      case 'mp': return allies.some(a => a.mp < 15) ? 70 : 15;
      default: return 50;
    }
  };
  let best = 0, bestV = -Infinity;
  for (const k of usableSkills(state, u)) {
    const v = value(skillsOf(u)[k]) * (0.9 + 0.2 * rng());
    if (v > bestV) { bestV = v; best = k; }
  }
  return { skill: best, target: target(skillsOf(u)[best]) };
}
