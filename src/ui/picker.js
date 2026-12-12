import { getUnit, aliveUnits, enemySide, skillsOf, canUseSkill } from '../battle/state.js';

// 自分の3人分のコマンド選択。すべて新しいオブジェクトを返す純粋関数
export function createPicker(state, side) {
  return { side, order: aliveUnits(state, side).map(u => u.id), index: 0, picks: {}, pendingSkill: null };
}

export const currentUnit = p => p.order[p.index] ?? null;
export const isComplete = p => p.order.every(id => id in p.picks);
export const commandsOf = p => ({ ...p.picks });

export function skillOptions(state, p) {
  const id = currentUnit(p);
  if (!id) return [];
  const u = getUnit(state, id);
  return skillsOf(u).map((s, index) => ({ index, name: s.name, mp: s.mp, enabled: canUseSkill(u, index) }));
}

const needsTarget = skill => skill.target === 'enemy' || skill.target === 'ally';

// 次に選ぶキャラ: 今より後ろの未選択、無ければ先頭からの未選択、全員済みなら order.length
function nextIndex(order, picks, from) {
  const n = order.length;
  for (let k = 1; k <= n; k++) {
    const i = from + k;
    if (i < n && !(order[i] in picks)) return i;
  }
  for (let i = 0; i < n; i++) if (!(order[i] in picks)) return i;
  return n;
}

function confirm(p, id, skill, target) {
  const picks = { ...p.picks, [id]: { skill, target } };
  return { ...p, picks, index: nextIndex(p.order, picks, p.index), pendingSkill: null };
}

// 選ぶキャラを切り替える(選び済みでもよい。選び直すと上書き)
export function focus(state, p, unitId) {
  const i = p.order.indexOf(unitId);
  if (i < 0) return p;
  return { ...p, index: i, pendingSkill: null };
}

// キャラをタップしたとき: 対象待ちで候補なら対象に、自分の側なら切り替え
export function tapUnit(state, p, unitId) {
  if (p.pendingSkill !== null && targetOptions(state, p).includes(unitId)) return chooseTarget(state, p, unitId);
  if (p.order.includes(unitId)) return focus(state, p, unitId);
  return p;
}

export function chooseSkill(state, p, index) {
  const id = currentUnit(p);
  if (!id) return p;
  const opt = skillOptions(state, p)[index];
  if (!opt || !opt.enabled) return p;
  const skill = skillsOf(getUnit(state, id))[index];
  return needsTarget(skill) ? { ...p, pendingSkill: index } : confirm(p, id, index, null);
}

export function targetOptions(state, p) {
  const id = currentUnit(p);
  if (!id || p.pendingSkill === null) return [];
  const skill = skillsOf(getUnit(state, id))[p.pendingSkill];
  const side = skill.target === 'enemy' ? enemySide(p.side) : p.side;
  return aliveUnits(state, side).map(u => u.id);
}

export function chooseTarget(state, p, unitId) {
  if (!targetOptions(state, p).includes(unitId)) return p;
  return confirm(p, currentUnit(p), p.pendingSkill, unitId);
}

export function back(p) {
  if (p.pendingSkill !== null) return { ...p, pendingSkill: null };
  if (p.index === 0) return p;
  const index = p.index - 1;
  const picks = { ...p.picks };
  delete picks[p.order[index]];
  return { ...p, index, picks };
}
