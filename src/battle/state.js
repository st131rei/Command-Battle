import { dogAlive } from './dog.js';
import { costumeImg } from '../data/cosmetics.js';
import { CHARACTERS } from '../data/characters.js';
import { BALANCE } from '../data/balance.js';
import { MANAGERS, MANAGER_IDS, likes } from '../data/managers.js';

function setupManagers(units, ids) {
  const managers = {};
  for (const side of ['A', 'B']) {
    const id = ids[side];
    if (!MANAGER_IDS.includes(id)) continue;
    const { uses, trait, rage } = MANAGERS[id];
    managers[side] = { id, left: uses };
    for (const u of units) {
      if (u.side !== side) {
        if (rage?.includes(u.friend)) u.managerTake = trait.rageTake;
        continue;
      }
      if (!likes(id, u.friend)) continue;
      for (const [stat, mult] of Object.entries(trait.stats ?? {})) {
        u.stats[stat] *= mult;
        if (stat === 'hp' || stat === 'mp') u.stats[stat] = Math.round(u.stats[stat]);   // HP・MP は整数のまま
        if (stat === 'hp') u.hp = Math.min(u.stats.hp, Math.round(u.hp * mult));
        if (stat === 'mp') u.mp = Math.min(u.stats.mp, Math.floor(u.mp * mult));   // 始まりの MP も同じ割合で増やす
      }
      if (trait.gauge) u.gauge = Math.min(u.gaugeMax, u.gauge + trait.gauge);
      if (trait.dotMult) u.dotMult = trait.dotMult;
    }
  }
  return managers.A || managers.B ? managers : undefined;
}

// 深層解放の特別な効果(fighter.deep)。無い・おかしい値は 0
const deepNum = (f, k) => { const v = f.deep?.[k]; return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0; };

function makeUnit(f, side, i) {
  const t = CHARACTERS[f.charId];
  const max = t.dog && Math.ceil(f.stats.hp * BALANCE.dog.hpRatio);
  return {
    ...(t.dog ? { dog: { hp: max, max, alive: true }, stay: 0, fetch: 0, rage: false } : {}),
    id: side + i, side, charId: f.charId, friend: t.friend, name: t.name, rank: t.rank,
    level: Number.isInteger(f.level) && f.level >= 1 ? f.level : 1,
    trait: t.trait, trait2: t.trait2 ?? null,
    stats: { ...f.stats }, hp: Number.isInteger(f.hp) && f.hp > 0 ? Math.min(f.hp, f.stats.hp) : f.stats.hp, mp: Math.floor(f.stats.mp * Math.min(1, BALANCE.mpStart + deepNum(f, 'mpStart'))),   // MP は最大の半分から(深層解放で増える)
    deep: { dmgUp: deepNum(f, 'dmgUp'), dmgDown: deepNum(f, 'dmgDown'), crit: deepNum(f, 'crit'), mpStart: deepNum(f, 'mpStart'), gauge: deepNum(f, 'gauge') },
    gauge: 0, gaugeMax: t.gaugeMax,
    mods: [], dots: [], guarding: false, countering: false,
    healBlock: 0, guardMult: 1, guardWide: false,
    caffeine: 0,   // カフェインチャージを使った回数(中毒で 0 に戻る)
    ...(t.skills.some(s => s.kind === 'refuse') ? { takenThisTurn: 0 } : {}),
    traitUsed: false, alive: true,
    ...(costumeImg(f.costume, f.charId) ? { costume: f.costume } : {}),   // コスチューム(見た目だけ。相手の画面にも出る)
  };
}

// Fighter = { charId, stats, level?, hp? }(育成・愛情度の補正後の値。level が無い・不正なら 1。hp は始まりの HP)(f.hp は最大以下の正の整数のときだけ。強敵戦の続き)
// opts(2026-12-16 強敵戦): lastTurn = このバトルの最終ターン、raid = 最終ターンの終わりに判定せず時間切れ(B の勝ち扱い)
export function createBattle(teamA, teamB, opts = {}) {
  const units = [...teamA.map((f, i) => makeUnit(f, 'A', i)), ...teamB.map((f, i) => makeUnit(f, 'B', i))];
  if (opts.raid && opts.raidTake) {
    const boss = units.find(u => u.side === 'B' && CHARACTERS[u.charId].boss);
    if (boss) {
      for (const [key, rate] of Object.entries(opts.raidStats ?? {})) boss.stats[key] *= rate;
      boss.raidTake = opts.raidTake;
      boss.weakness = opts.weakness;
    }
  }
  // 特性「予習済み」: その側の全員の必殺ゲージを最初からためておく(同じ側に何人いても1回)
  for (const side of ['A', 'B']) {
    const mine = units.filter(u => u.side === side);
    if (!mine.some(u => u.trait === 'prepared')) continue;
    for (const u of mine) u.gauge = Math.min(u.gaugeMax, u.gauge + BALANCE.preparedGauge);
  }
  const managers = opts.managers && setupManagers(units, opts.managers);
  return { turn: 1, units, winner: null,
    ...(managers ? { managers } : {}),
    ...(units.some(u => skillsOf(u).some(s => s.kind === 'parcel')) ? { parcels: [] } : {}),
    ...(Number.isInteger(opts.lastTurn) && opts.lastTurn > 0 ? { lastTurn: opts.lastTurn } : {}),
    ...(opts.raid ? { raid: true } : {}),
    // みんなで倒すレイド(2026-12-25): 子分(ボスでない B 側)を全員倒すと、ボスの受けるダメージ ×exposedTake
    ...(opts.raid && opts.exposedTake > 0 ? { exposedTake: opts.exposedTake } : {}) };
}

export const getUnit = (state, id) => state.units.find(u => u.id === id);
export const aliveUnits = (state, side) => state.units.filter(u => u.side === side && u.alive);
export const enemySide = side => (side === 'A' ? 'B' : 'A');
// 技の一覧。逆鱗なら逆鱗の技。まてを使った次のターンと、まてを3回重ねた後は、技2が取ってこい!(2026-12-25)
export const BASIC = { name: '通常攻撃', kind: 'attack', target: 'enemy', power: 100, mp: 0 };
const basic = BASIC;
export function skillsOf(unit) {
  const skills = nativeSkills(unit);
  if (skills[0].mp > unit.mp || unit.ban?.skill === skills[0].name) return [basic, ...skills.slice(1)];
  return skills;
}

export function nativeSkills(unit) {
  const c = CHARACTERS[unit.charId];
  if (unit.rage) return c.rageSkills;
  if (c.fetchSkill && (unit.fetch > 0 || unit.stay >= BALANCE.dog.stayMax)) return c.skills.map((s, i) => (i === 1 ? c.fetchSkill : s));
  return c.skills;
}

export const downAllies = (state, side) => state.units.filter(u => u.side === side && !u.alive);

export function canUseSkill(unit, i, state) {
  const skill = skillsOf(unit)[i];
  if (skill && unit.ban?.skill === skill.name) return false;
  if (skill?.kind === 'finePlay' && unit.finePlayUses >= BALANCE.finePlayLimit) return false;
  if (skill?.needsDog && !dogAlive(unit)) return false;
  if (skill?.kind === 'stay' && unit.stay >= BALANCE.dog.stayMax) return false;
  if (skill?.target === 'allyDown' && !skill.fallback && (!state || !downAllies(state, unit.side).length)) return false;
  if (i === 0) return true;
  if (i === 3) return unit.gauge >= unit.gaugeMax;
  if (i === 1 || i === 2) return unit.mp >= skillsOf(unit)[i].mp;
  return false;
}
