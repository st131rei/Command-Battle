export const TRAITS = ['reviveOnce', 'poisonImmune', 'counterChance', 'regen', 'tough', 'cleanse'];
export const TRAITS2 = ['anchor', 'holyLight', 'small', 'mpRegen'];
export const DOTS = ['poison', 'bruise', 'shock', 'devour', 'burn'];
export const KINDS = ['attack', 'buff', 'debuff', 'poison', 'guard', 'counter', 'gauge', 'heal'];
export const TARGETS = ['enemy', 'enemyAll', 'ally', 'allyAll', 'self'];
const STATS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];
const MOD_STATS = ['atk', 'def', 'spd', 'foc'];

const isNum = x => typeof x === 'number' && Number.isFinite(x);

function checkSkill(s, where, errs, nested = false) {
  if (!s || typeof s !== 'object') { errs.push(`${where}: 技がない`); return; }
  if (typeof s.name !== 'string' || !s.name) errs.push(`${where}: name がない`);
  if (!KINDS.includes(s.kind)) errs.push(`${where}: 未知の kind ${s.kind}`);
  if (!TARGETS.includes(s.target)) errs.push(`${where}: 未知の target ${s.target}`);
  if (!isNum(s.mp) || s.mp < 0) errs.push(`${where}: mp が不正`);
  if (s.kind === 'attack' && !(isNum(s.power) && s.power > 0)) errs.push(`${where}: attack に power がない`);
  if (s.kind === 'poison' && s.power !== undefined && !(isNum(s.power) && s.power > 0)) errs.push(`${where}: power が不正`);
  if (s.kind === 'buff' || s.kind === 'debuff') {
    if (!MOD_STATS.includes(s.stat)) errs.push(`${where}: stat が不正`);
    if (!(isNum(s.mult) && s.mult > 0)) errs.push(`${where}: mult が不正`);
    if (!(Number.isInteger(s.turns) && s.turns > 0)) errs.push(`${where}: turns が不正`);
  }
  if ((s.kind === 'debuff' || s.kind === 'poison') && !(isNum(s.chance) && s.chance >= 0 && s.chance <= 1)) errs.push(`${where}: chance が不正`);
  if (s.kind === 'gauge' && !(isNum(s.amount) && s.amount > 0)) errs.push(`${where}: amount が不正`);
  if (s.kind === 'heal' && !(isNum(s.ratio) && s.ratio > 0 && s.ratio <= 1)) errs.push(`${where}: ratio が不正`);
  if (s.dot !== undefined && (s.kind !== 'poison' || !DOTS.includes(s.dot))) errs.push(`${where}: dot が不正`);
  if (s.cure !== undefined && typeof s.cure !== 'boolean') errs.push(`${where}: cure が不正`);
  if (s.also !== undefined) {
    if (nested) errs.push(`${where}: 追加効果の中に追加効果は書けない`);
    else if (!Array.isArray(s.also)) errs.push(`${where}: also が配列でない`);
    else s.also.forEach((x, i) => checkSkill(x, `${where}.also[${i}]`, errs, true));
  }
}

// 問題の説明の配列を返す。空なら正常
export function validateData(chars, friendships) {
  const errs = [];
  const friends = new Set();
  for (const [key, c] of Object.entries(chars)) {
    if (c.id !== key) errs.push(`${key}: id とキーが一致しない`);
    if (typeof c.friend !== 'string' || !c.friend) errs.push(`${key}: friend がない`);
    else friends.add(c.friend);
    if (c.rank !== 'SR' && c.rank !== 'SSR') errs.push(`${key}: rank が不正`);
    for (const st of STATS) if (!(isNum(c.base?.[st]) && c.base[st] > 0)) errs.push(`${key}: base.${st} が不正`);
    if (!(isNum(c.gaugeMax) && c.gaugeMax > 0)) errs.push(`${key}: gaugeMax が不正`);
    if (c.trait !== null && !TRAITS.includes(c.trait)) errs.push(`${key}: 未知の特性 ${c.trait}`);
    if (c.trait2 != null && !TRAITS2.includes(c.trait2)) errs.push(`${key}: 未知の特性 ${c.trait2}`);
    const pct = x => isNum(x) && x >= 0 && x <= 100;
    if (c.face !== undefined && !(c.face && pct(c.face.x) && pct(c.face.y))) errs.push(`${key}: face が不正`);
    if (c.flip !== undefined && typeof c.flip !== 'boolean') errs.push(`${key}: flip が不正`);
    if (!Array.isArray(c.skills) || c.skills.length !== 4) { errs.push(`${key}: 技が4つでない`); continue; }
    c.skills.forEach((s, i) => checkSkill(s, `${key}.skills[${i}]`, errs));
    if (c.skills[0]?.mp !== 0) errs.push(`${key}: 技1の mp が 0 でない`);
    if (c.skills[3]?.mp !== 0) errs.push(`${key}: 必殺技の mp が 0 でない`);
  }
  friendships.forEach((f, i) => {
    if (!Array.isArray(f.pair) || f.pair.length !== 2) { errs.push(`友情技[${i}]: pair が不正`); return; }
    for (const p of f.pair) if (!friends.has(p)) errs.push(`友情技[${i}]: 存在しない friend ${p}`);
    checkSkill(f.skill, `友情技[${i}]`, errs);
  });
  return errs;
}
