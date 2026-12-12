import { getUnit, aliveUnits, enemySide, skillsOf, canUseSkill } from './state.js';
import { effectiveStat } from './damage.js';
import { pick } from './rng.js';

// 技の target に合う対象を決める。不正ならその側のランダムな生存ユニット
export function resolveTarget(state, unit, skill, wanted, rng) {
  if (skill.target === 'enemy' || skill.target === 'ally') {
    const side = skill.target === 'enemy' ? enemySide(unit.side) : unit.side;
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
    const ok = c && Number.isInteger(c.skill) && c.skill >= 0 && c.skill <= 3 && canUseSkill(u, c.skill);
    const skill = ok ? c.skill : 0;
    out[u.id] = { skill, target: resolveTarget(state, u, skillsOf(u)[skill], ok ? c.target : null, rng) };
  }
  return out;
}

// 必殺技と通常の技に分け、それぞれ実効素早さの降順(同値は乱数)。通常では先制が前
export function actionOrder(state, normalized, rng) {
  const keyed = Object.keys(normalized).map(id => {
    const u = getUnit(state, id);
    return { id, special: normalized[id].skill === 3, first: u.trait === 'firstStrike', spd: effectiveStat(u, 'spd'), tie: rng() };
  });
  const bySpd = (a, b) => b.spd - a.spd || b.tie - a.tie;
  const specials = keyed.filter(k => k.special).sort(bySpd).map(k => k.id);
  const normals = keyed.filter(k => !k.special)
    .sort((a, b) => (b.first - a.first) || bySpd(a, b)).map(k => k.id);
  return { specials, normals };
}

// ホストとゲストのコマンドを1つにまとめる。各プレイヤーは自分の側(A=ホスト、B=ゲスト)だけ
export function mergeCommands(cmdsA, cmdsB) {
  const out = {};
  for (const [side, cmds] of [['A', cmdsA], ['B', cmdsB]]) {
    for (const [id, c] of Object.entries(cmds || {})) if (id.startsWith(side)) out[id] = c;
  }
  return out;
}
