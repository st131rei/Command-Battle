import { getUnit, aliveUnits, enemySide, skillsOf, canUseSkill } from '../battle/state.js';

// 自分の3人分のコマンド選択。すべて新しいオブジェクトを返す純粋関数
// 確定のしかた: 単体技は技を選んでから対象をタップ、それ以外の技は同じ技をもう一度タップ
// last: キャラごとに前回選んだ対象 { [unitId]: { enemy, ally } }(単体技のおすすめの対象に使う)
// prev を渡すと次のターン用: 前のターンの技と対象を引き継ぐ(使えない技・倒れた対象・倒れたキャラは未選択)
export function createPicker(state, side, prev = null) {
  const order = aliveUnits(state, side).map(u => u.id);
  const p = { side, order, index: 0, picks: {}, pendingSkill: null, last: { ...(prev?.last || {}) } };
  if (!prev) return p;
  const picks = {};
  for (const id of order) {
    const pk = prev.picks?.[id];
    if (!pk || !canUseSkill(getUnit(state, id), pk.skill)) continue;
    const skill = skillsOf(getUnit(state, id))[pk.skill];
    if (needsTarget(skill) && !candidates(state, side, skill).includes(pk.target)) continue;
    picks[id] = { ...pk };
  }
  const first = order.findIndex(id => !(id in picks));
  return { ...p, picks, index: first < 0 ? 0 : first };
}

export const currentUnit = p => p.order[p.index] ?? null;
// 技を押しただけでまだ決めていない(1回目のタップ・対象待ち)キャラがいる間は完了にしない
const undecided = p => {
  const id = currentUnit(p);
  return !!id && p.pendingSkill !== null && p.pendingSkill !== p.picks[id]?.skill;
};
export const isComplete = p => p.order.every(id => id in p.picks) && !undecided(p);
export const commandsOf = p => ({ ...p.picks });

export function skillOptions(state, p) {
  const id = currentUnit(p);
  if (!id) return [];
  const u = getUnit(state, id);
  return skillsOf(u).map((s, index) => ({ index, name: s.name, mp: s.mp, enabled: canUseSkill(u, index) }));
}

const needsTarget = skill => skill.target === 'enemy' || skill.target === 'ally';
const kindOf = skill => (skill.target === 'enemy' ? 'enemy' : 'ally');
const candidates = (state, side, skill) => aliveUnits(state, skill.target === 'enemy' ? enemySide(side) : side).map(u => u.id);

// 次に選ぶキャラ: 順番どおり次のキャラ(選び済みでも)。最後のキャラの後は先頭からの未選択、全員済みなら order.length
function nextIndex(order, picks, from) {
  const n = order.length;
  if (from + 1 < n) return from + 1;
  for (let i = 0; i < n; i++) if (!(order[i] in picks)) return i;
  return n;
}

// 選び済みで敵を対象にする技なら、相手をタップするだけで選び直せるよう対象待ちにする。
// 味方を対象にする技は対象待ちにしない(味方の札のタップをキャラの切り替えに使うため)
const pendingOf = (state, p, picks, i) => {
  const id = p.order[i];
  const pk = picks[id];
  if (!pk || !pk.target) return null;
  return skillsOf(getUnit(state, id))[pk.skill].target === 'enemy' ? pk.skill : null;
};

function confirm(state, p, id, skill, target) {
  const picks = { ...p.picks, [id]: { skill, target } };
  let last = p.last || {};
  if (target) {
    const kind = kindOf(skillsOf(getUnit(state, id))[skill]);
    last = { ...last, [id]: { ...last[id], [kind]: target } };
  }
  const index = nextIndex(p.order, picks, p.index);
  return { ...p, picks, last, index, pendingSkill: pendingOf(state, p, picks, index) };
}

// 選ぶキャラを切り替える(選び済みでもよい。選び直すと上書き)。
// 対象のある技を選び済みなら、そのまま対象を選び直せるよう対象待ちにする
export function focus(state, p, unitId) {
  const i = p.order.indexOf(unitId);
  if (i < 0) return p;
  return { ...p, index: i, pendingSkill: pendingOf(state, p, p.picks, i) };
}

// キャラをタップしたとき: 対象待ちで候補なら対象に、自分の側なら切り替え
export function tapUnit(state, p, unitId) {
  if (targetOptions(state, p).includes(unitId)) return chooseTarget(state, p, unitId);
  if (p.order.includes(unitId)) return focus(state, p, unitId);
  return p;
}

export function chooseSkill(state, p, index) {
  const id = currentUnit(p);
  if (!id) return p;
  const opt = skillOptions(state, p)[index];
  if (!opt || !opt.enabled) return p;
  const skill = skillsOf(getUnit(state, id))[index];
  if (!needsTarget(skill) && p.pendingSkill === index) return confirm(state, p, id, index, null);
  return { ...p, pendingSkill: index };
}

// 選んでいる技が対象のない技なら null、単体技なら候補
const pendingTargetSkill = (state, p) => {
  const id = currentUnit(p);
  if (!id || p.pendingSkill === null) return null;
  const skill = skillsOf(getUnit(state, id))[p.pendingSkill];
  return needsTarget(skill) ? skill : null;
};

export function targetOptions(state, p) {
  const skill = pendingTargetSkill(state, p);
  return skill ? candidates(state, p.side, skill) : [];
}

// 単体技のおすすめの対象: そのキャラが前回選んだ対象(生きていれば)、または候補がただ1人。無ければ null
export function suggestedTarget(state, p) {
  const skill = pendingTargetSkill(state, p);
  if (!skill) return null;
  const opts = candidates(state, p.side, skill);
  const remembered = p.last?.[currentUnit(p)]?.[kindOf(skill)];
  return opts.includes(remembered) ? remembered : opts.length === 1 ? opts[0] : null;
}

export function chooseTarget(state, p, unitId) {
  if (!targetOptions(state, p).includes(unitId)) return p;   // 対象のない技を選んでいる間は何もしない
  return confirm(state, p, currentUnit(p), p.pendingSkill, unitId);
}

export function back(p) {
  if (p.pendingSkill !== null) return { ...p, pendingSkill: null };
  if (p.index === 0) return p;
  const index = p.index - 1;
  const picks = { ...p.picks };
  delete picks[p.order[index]];
  return { ...p, index, picks };
}
