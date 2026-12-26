import { defaultBan } from './spot.js';
import { canTargetDog, dogAlive, dogOwner } from './dog.js';
import { getUnit, downAllies, aliveUnits, enemySide, skillsOf, nativeSkills, canUseSkill } from './state.js';
import { effectiveStat } from './damage.js';
import { pick } from './rng.js';
import { BALANCE } from '../data/balance.js';

// 技の target に合う対象を決める。不正ならその側のランダムな生存ユニット
export function resolveTarget(state, unit, skill, wanted, rng) {
  if (skill.target === 'allyDown') {
    const pool = downAllies(state, unit.side);
    return pool.find(t => t.id === wanted)?.id ?? (pool.length ? pick(rng, pool).id : null);
  }
  if (skill.target === 'enemy' || skill.target === 'ally') {
    const side = skill.target === 'enemy' ? enemySide(unit.side) : unit.side;
    if (canTargetDog(skill)) {
      const owner = dogOwner(state, wanted);
      if (dogAlive(owner) && owner.side === side) return wanted;
    }
    const t = getUnit(state, wanted);
    if (t && t.alive && t.side === side) return t.id;
    const pool = aliveUnits(state, side);
    return pool.length ? pick(rng, pool).id : null;
  }
  return null;
}

// 生きている全ユニットのコマンドを1件ずつ返す。未指定・不正は技1・ランダム対象
export function normalizeCommands(state, commands, rng) {
  const out = {};
  for (const u of state.units) {
    if (!u.alive) continue;
    const c = commands?.[u.id];
    const ok = c && Number.isInteger(c.skill) && c.skill >= 0 && c.skill <= 3 && canUseSkill(u, c.skill, state);
    const skill = ok ? c.skill : 0;
    const n = { skill, target: resolveTarget(state, u, skillsOf(u)[skill], ok ? c.target : null, rng) };
    if (skill === 0 && skillsOf(u)[0].name === '通常攻撃') n.basic = true;
    if (skillsOf(u)[skill].kind === 'parcel') n.delay = [1, 2, 3].includes(c?.delay) ? c.delay : 2;
    if (skillsOf(u)[skill].kind === 'ban' && n.target) {
      n.ban = [0, 1, 2].includes(c?.ban) ? c.ban : defaultBan(getUnit(state, n.target));
      // 封じる技はターンの始めの名前で決める(まて→取ってこい! などで途中に技が替わっても、選んだ技を封じる。2026-12-26)
      n.banSkill = nativeSkills(getUnit(state, n.target))[n.ban].name;
    }
    if (c?.anchor === true && u.trait2 === 'anchor') n.anchor = true;
    const second = smallSecond(state, u, skill, c?.second, rng);
    if (second) n.second = second;
    out[u.id] = n;
  }
  return out;
}

// 特性「スモール」: ターンの始めに HP が smallHp 以上なら2つ目の技。必殺技は2回のうち1回、MP は2回ぶん
export const smallActive = u => u.trait2 === 'small' && u.hp >= u.stats.hp * BALANCE.smallHp;
function smallSecond(state, u, first, c, rng) {
  if (!smallActive(u)) return null;
  c = c || { skill: 0 };   // 2回目を選んでいなければ技1
  const skills = skillsOf(u);
  const mpLeft = u.mp - (first !== 3 ? skills[first].mp : 0);
  let k = Number.isInteger(c.skill) && c.skill >= 0 && c.skill <= 3 ? c.skill : 0;
  if (k === 3 && (first === 3 || !canUseSkill(u, 3, state))) k = 0;
  if ((k === 1 || k === 2) && mpLeft < skills[k].mp) k = 0;
  if (u.ban?.skill === skills[k].name) k = 0;
  const out = { skill: k, target: resolveTarget(state, u, skills[k], k === c.skill ? c.target : null, rng) };
  if (k === 0 && skills[0].name === '通常攻撃') out.basic = true;   // 2回目の通常攻撃も BAN で不発にしない(2026-12-26)
  return out;
}

// 行動順: 必殺技も通常の技も区別せず実効素早さの降順(同値は乱数)。アンカーで「最後に動く」を選んだキャラは全員の後
// 行動の順: 最初に動く技(かばう SSR)→ 速さの高い順 → 最後に動く(アンカー・last の技)
export function actionOrder(state, normalized, rng) {
  return Object.keys(normalized).map(id => {
    const u = getUnit(state, id);
    const c = normalized[id];
    const sk = skillsOf(u)[c.skill];
    const band = sk?.first ? -1 : c.anchor || sk?.last ? 1 : 0;
    return { id, band, spd: effectiveStat(u, 'spd'), tie: rng() };
  }).sort((a, b) => (a.band - b.band) || b.spd - a.spd || b.tie - a.tie).map(k => k.id);
}

// ホストとゲストのコマンドを1つにまとめる。各プレイヤーは自分の側(A=ホスト、B=ゲスト)だけ
export function mergeCommands(cmdsA, cmdsB) {
  const out = {};
  for (const [side, cmds] of [['A', cmdsA], ['B', cmdsB]]) {
    for (const [id, c] of Object.entries(cmds || {})) if (id.startsWith(side)) out[id] = c;
  }
  return out;
}
