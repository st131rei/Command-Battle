import { isNum } from './is.js';
export const TRAITS = ['reviveOnce', 'poisonImmune', 'counterChance', 'regen', 'tough', 'blessing', 'cleanse', 'prepared', 'transfer', 'redeliver', 'loyalDog', 'fury', 'speedStar', 'rounds'];
const TRAITS2 = ['anchor', 'holyLight', 'small', 'mpRegen', 'fielder'];
const DOTS = ['poison', 'bruise', 'shock', 'devour', 'burn'];
export const KINDS = ['attack', 'buff', 'debuff', 'poison', 'guard', 'counter', 'gauge', 'heal', 'mp', 'healBlock', 'catalyst', 'extendDots', 'dispel', 'stealBuffs', 'revive', 'parcel', 'refuse', 'lottery', 'stay', 'mpDrain', 'ban', 'finePlay'];
const TARGETS = ['enemy', 'enemyAll', 'ally', 'allyAll', 'allyDown', 'self'];
const STATS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];
const MOD_STATS = ['atk', 'def', 'spd', 'foc'];
const BUFF_STATS = [...MOD_STATS, 'gauge', 'cut'];   // gauge: 必殺ゲージの上昇量(強化だけ)。cut: 被ダメ軽減(強化だけ。倍率は 1 未満)


function checkSkill(s, where, errs, nested = false) {
  if (!s || typeof s !== 'object') { errs.push(`${where}: 技がない`); return; }
  if (typeof s.name !== 'string' || !s.name) errs.push(`${where}: name がない`);
  if (!KINDS.includes(s.kind)) errs.push(`${where}: 未知の kind ${s.kind}`);
  if (!TARGETS.includes(s.target)) errs.push(`${where}: 未知の target ${s.target}`);
  if ((s.spots !== undefined || s.kind === 'ban' || s.perSpot) && !(Number.isInteger(s.spots) && s.spots > 0)) errs.push(where + ': spots が不正');
  if (s.spotBonus !== undefined && !(isNum(s.spotBonus) && s.spotBonus > 0)) errs.push(where + ': spotBonus が不正');
  if (s.perSpot !== undefined && s.perSpot !== true) errs.push(where + ': perSpot が不正');
  if (!isNum(s.mp) || s.mp < 0) errs.push(`${where}: mp が不正`);
  if (s.kind === 'lottery') {
    const p = s.odds;
    if (!Array.isArray(p) || p.length !== 3 || ![...p].every(v => isNum(v) && v >= 0 && v <= 1)
      || Math.abs(p[0] + p[1] + p[2] - 1) > 1e-9) errs.push(`${where}: odds が不正`);
  }
  if (s.kind === 'refuse' && !(isNum(s.ratio) && s.ratio >= 0 && s.ratio <= 1)) errs.push(`${where}: ratio が不正`);
  if (s.kind === 'parcel' && (Object.keys(s.powers ?? {}).length !== 3 || ![1, 2, 3].every(i => isNum(s.powers[i]) && s.powers[i] > 0))) errs.push(`${where}: powers が不正`);
  if (s.kind === 'attack' && !(isNum(s.power) && s.power > 0)) errs.push(`${where}: attack に power がない`);
  if (s.kind === 'poison' && s.power !== undefined && !(isNum(s.power) && s.power > 0)) errs.push(`${where}: power が不正`);
  if (s.kind === 'buff' || s.kind === 'debuff') {
    if (!(s.kind === 'buff' ? BUFF_STATS : MOD_STATS).includes(s.stat)) errs.push(`${where}: stat が不正`);
    if (!(isNum(s.mult) && s.mult > 0)) errs.push(`${where}: mult が不正`);
    if (s.stat === 'cut' && !(s.mult < 1)) errs.push(`${where}: 被ダメ軽減の mult は 1 未満`);
    if (!(Number.isInteger(s.turns) && s.turns > 0)) errs.push(`${where}: turns が不正`);
  }
  if ((s.kind === 'debuff' || s.kind === 'poison') && !(isNum(s.chance) && s.chance >= 0 && s.chance <= 1)) errs.push(`${where}: chance が不正`);
  if ((s.kind === 'gauge' || s.kind === 'mp' || s.kind === 'mpDrain') && !(isNum(s.amount) && s.amount > 0)) errs.push(`${where}: amount が不正`);
  if (s.kind === 'healBlock' && !(Number.isInteger(s.turns) && s.turns > 0)) errs.push(`${where}: turns が不正`);
  if (s.kind === 'extendDots' && !(Number.isInteger(s.amount) && s.amount > 0)) errs.push(`${where}: amount が不正`);
  if (s.kind === 'poison' && s.turns !== undefined && !(Number.isInteger(s.turns) && s.turns > 0)) errs.push(`${where}: turns が不正`);
  for (const f of ['mark', 'dogHit', 'needsDog', 'keepsake', 'sure', 'first']) if (s[f] !== undefined && typeof s[f] !== 'boolean') errs.push(`${where}: ${f} が不正`);
  if (s.takeMult !== undefined && !(isNum(s.takeMult) && s.takeMult > 0)) errs.push(`${where}: takeMult が不正`);
  if ((s.kind === 'revive') !== (s.target === 'allyDown')) errs.push(`${where}: revive の対象が不正`);
  if (['heal', 'revive'].includes(s.kind) && !(isNum(s.ratio) && s.ratio > 0 && s.ratio <= 1)) errs.push(`${where}: ratio が不正`);
  if (s.dot !== undefined && (s.kind !== 'poison' || !DOTS.includes(s.dot))) errs.push(`${where}: dot が不正`);
  if (s.cure !== undefined && typeof s.cure !== 'boolean') errs.push(`${where}: cure が不正`);
  for (const f of ['hits', 'markOnCrit']) if (s[f] !== undefined && !(Number.isInteger(s[f]) && s[f] > 0)) errs.push(where + ': ' + f + ' が不正');
  if (s.combo !== undefined) {
    if (nested || !s.combo || typeof s.combo.text !== 'string' || !s.combo.text || !Array.isArray(s.combo.also) || (!s.combo.also.length && !s.combo.patch)) errs.push(`${where}: combo が不正`);
    else if (s.combo.patch && !(((s.perSpot && Number.isInteger(s.combo.patch.spots) && s.combo.patch.spots > 0) || (s.markOnCrit && Number.isInteger(s.combo.patch.markOnCrit) && s.combo.patch.markOnCrit > 0)) && Object.keys(s.combo.patch).length === 1)) errs.push(where + ": patch が不正");
    else s.combo.also.forEach((x, i) => checkSkill(x, `${where}.combo[${i}]`, errs, true));
  }
  if (s.also !== undefined) {
    if (nested) errs.push(`${where}: 追加効果の中に追加効果は書けない`);
    else if (!Array.isArray(s.also)) errs.push(`${where}: also が配列でない`);
    else s.also.forEach((x, i) => checkSkill(x, `${where}.also[${i}]`, errs, true));
  }
}

// 問題の説明の配列を返す。空なら正常
export function validateData(chars) {
  const errs = [];
  for (const key of Object.getOwnPropertyNames(chars)) {
    const c = chars[key];
    if (c.id !== key) errs.push(`${key}: id とキーが一致しない`);
    if (typeof c.friend !== 'string' || !c.friend) errs.push(`${key}: friend がない`);
    if (c.rank !== 'SR' && c.rank !== 'SSR') errs.push(`${key}: rank が不正`);
    for (const st of STATS) if (!(isNum(c.base?.[st]) && c.base[st] > 0)) errs.push(`${key}: base.${st} が不正`);
    if (!(isNum(c.gaugeMax) && c.gaugeMax > 0)) errs.push(`${key}: gaugeMax が不正`);
    if (c.trait !== null && !TRAITS.includes(c.trait)) errs.push(`${key}: 未知の特性 ${c.trait}`);
    if (c.trait2 != null && !TRAITS2.includes(c.trait2)) errs.push(`${key}: 未知の特性 ${c.trait2}`);
    const pct = x => isNum(x) && x >= 0 && x <= 100;
    if (c.face !== undefined && !(c.face && pct(c.face.x) && pct(c.face.y))) errs.push(`${key}: face が不正`);
    if (c.flip !== undefined && typeof c.flip !== 'boolean') errs.push(`${key}: flip が不正`);
    if (c.spec !== undefined && (!Array.isArray(c.spec) || c.spec.some(s =>
      typeof s?.h !== 'string' || !Array.isArray(s.p) || s.p.some(line => typeof line !== 'string')))) errs.push(`${key}: 仕様の形式が不正`);
    if (c.dog || c.rageSkills !== undefined) {
      if (!Array.isArray(c.rageSkills) || c.rageSkills.length !== 4) errs.push(key + ': rageSkills が4つでない');
      else c.rageSkills.forEach((s, i) => checkSkill(s, key + '.rageSkills[' + i + ']', errs));
    }
    if (!Array.isArray(c.skills) || c.skills.length !== 4) { errs.push(`${key}: 技が4つでない`); continue; }
    c.skills.forEach((s, i) => checkSkill(s, `${key}.skills[${i}]`, errs));
    if (c.skills[0]?.mp !== 0 && !c.skills[0]?.spots) errs.push(`${key}: 技1の mp が 0 でない`);
    if (c.skills[3]?.mp !== 0) errs.push(`${key}: 必殺技の mp が 0 でない`);
    c.skills.slice(0, 3).forEach((s, i) => { if (s?.combo !== undefined) errs.push(`${key}.skills[${i}]: 連携ボーナスは必殺技だけ`); });
  }
  return errs;
}
