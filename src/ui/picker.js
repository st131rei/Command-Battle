import { defaultBan } from '../battle/spot.js';
import { canTargetDog, dogAlive, dogId } from '../battle/dog.js';
import { getUnit, downAllies, aliveUnits, enemySide, skillsOf, canUseSkill } from '../battle/state.js';
import { smallActive } from '../battle/commands.js';

// 自分の3人分のコマンド選択。すべて新しいオブジェクトを返す純粋関数
// 確定のしかた: 単体技は技を選んでから対象をタップ、それ以外の技は同じ技をもう一度タップ
// last: キャラごとに前回選んだ対象 { [unitId]: { enemy, ally } }(単体技のおすすめの対象に使う)
// prev を渡すと次のターン用: 前のターンの技と対象を引き継ぐ(使えない技・倒れた対象・倒れたキャラは未選択)。
// どのターンも先頭のキャラの技選択から始める
// 特性スモールで2回動けるキャラは、1回目(stage 0)を決めると同じキャラの2回目(stage 1 = picks[id].second)に移る
// 特性アンカーの「最後に動く」は anchors { [unitId]: true }(次のターンにも引き継ぐ)。
// 引き継いだもの(carried。そのターンに切り替えていない)は必殺技には効かない: 必殺技を選ぶと外れ、またオンにすれば効く(2026-12-28 ユーザー指示)
// 時間指定便の届くターンは delays { [unitId]: 1|2|3 }(技を押した時点で選べる。次のターンにも引き継ぐ)
export function createPicker(state, side, prev = null) {
  const order = aliveUnits(state, side).map(u => u.id);
  const p = { side, order, index: 0, stage: 0, picks: {}, pendingSkill: null, last: { ...(prev?.last || {}) }, anchors: { ...(prev?.anchors || {}) }, carried: { ...(prev?.anchors || {}) }, delays: { ...(prev?.delays || {}) } };
  if (!prev) return p;
  const picks = {};
  const valid = (u, pk, mp) => {
    if (!pk || !usable(state, u, pk.skill, mp)) return false;
    const skill = skillsOf(u)[pk.skill];
    return !needsTarget(skill, state, side) || candidates(state, side, skill).includes(pk.target);
  };
  for (const id of order) {
    const u = getUnit(state, id);
    const pk = prev.picks?.[id];
    if (!valid(u, pk, u.mp)) continue;
    const { second, ...first } = pk;
    picks[id] = { ...first };
    if (smallActive(u) && second && !(second.skill === 3 && first.skill === 3) && valid(u, second, u.mp - costOf(u, first.skill))) picks[id].second = { ...second };
  }
  // ターンの最初は必ず先頭のキャラの1回目から(選び済みでも。2回目だけにすると1回目を選び直せない)
  dropCarried(p.anchors, p.carried, picks);
  return { ...p, picks, index: 0, stage: 0, pendingSkill: pendingOf(state, p, picks, 0, 0) };
}

// 引き継いだ「最後に動く」を、必殺技を選んでいるキャラから外す(anchors・carried を書き換える)
function dropCarried(anchors, carried, picks) {
  for (const id of Object.keys(carried)) if (picks[id]?.skill === 3) { delete anchors[id]; delete carried[id]; }
}

// スモール: 1回目と2回目のどちらを選ぶかを切り替える(2回目は1回目を決めてから)
export function toggleStage(state, p) {
  const id = currentUnit(p);
  if (!id || !needsSecond(state, id) || !p.picks[id]) return p;
  const stage = p.stage ? 0 : 1;
  return { ...p, stage, pendingSkill: pendingOf(state, p, p.picks, p.index, stage) };
}

// スモールで1回目だけ決まっているキャラは2回目から選ぶ
const stageFor = (state, picks, id) => (id && picks[id] && !picks[id].second && needsSecond(state, id) ? 1 : 0);

const costOf = (u, k) => (k !== 3 ? skillsOf(u)[k].mp : 0);
// その MP で使えるか(必殺技はゲージ)
const usable = (state, u, k, mp) => canUseSkill(u, k, state) && (k === 3 || mp >= skillsOf(u)[k].mp);
const slotOf = (p, id, stage) => (stage ? p.picks[id]?.second : p.picks[id]);
const needsSecond = (state, id) => smallActive(getUnit(state, id));

export const currentUnit = p => p.order[p.index] ?? null;
// 技を押しただけでまだ決めていない(1回目のタップ・対象待ち)キャラがいる間は完了にしない
const undecided = p => {
  const id = currentUnit(p);
  return !!id && p.pendingSkill !== null && p.pendingSkill !== slotOf(p, id, p.stage)?.skill;
};
// 全員の技がそろっている(2回動くキャラは2つとも)
export const isComplete = (state, p) =>
  p.order.every(id => id in p.picks && (!needsSecond(state, id) || p.picks[id].second)) && !undecided(p);
export const commandsOf = p => {
  const out = {};
  for (const [id, pk] of Object.entries(p.picks)) out[id] = p.anchors?.[id] ? { ...pk, anchor: true } : { ...pk };
  return out;
};
export const isSecondStage = p => p.stage === 1;

// 特性アンカーの「最後に動く」を切り替える(アンカーでないキャラは何もしない)
export function toggleAnchor(state, p, unitId) {
  if (getUnit(state, unitId)?.trait2 !== 'anchor' || !p.order.includes(unitId)) return p;
  const anchors = { ...p.anchors }, carried = { ...p.carried };
  if (anchors[unitId]) delete anchors[unitId]; else anchors[unitId] = true;
  delete carried[unitId];   // そのターンに切り替えたら引き継ぎではない
  return { ...p, anchors, carried };
}

export function skillOptions(state, p) {
  const id = currentUnit(p);
  if (!id) return [];
  const u = getUnit(state, id);
  const first = p.stage ? p.picks[id] : null;   // 2回目: 1回目の MP を引き、必殺技は2回のうち1回
  const mp = u.mp - (first ? costOf(u, first.skill) : 0);
  return skillsOf(u).map((s, index) => ({
    index, name: s.name, mp: s.mp,
    enabled: usable(state, u, index, mp) && !(first && index === 3 && first.skill === 3),
  }));
}

// 倒れた味方がいないときの代わりの効果がある技(祝い済みな音)は、そのとき対象を選ばない
const needsTarget = (skill, state, side) => skill.target === 'enemy' || skill.target === 'ally'
  || (skill.target === 'allyDown' && !(skill.fallback && !downAllies(state, side).length));
const kindOf = skill => (skill.target === 'enemy' ? 'enemy' : 'ally');
const candidates = (state, side, skill) => (skill.target === 'allyDown' ? downAllies(state, side) : aliveUnits(state, skill.target === 'enemy' ? enemySide(side) : side)).flatMap(u => canTargetDog(skill) && dogAlive(u) ? [u.id, dogId(u)] : [u.id]);

// 次に選ぶキャラ: 順番どおり次のキャラ(選び済みでも)。最後のキャラの後は先頭からの未選択、全員済みなら order.length
function nextIndex(order, picks, from) {
  const n = order.length;
  if (from + 1 < n) return from + 1;
  for (let i = 0; i < n; i++) if (!(order[i] in picks)) return i;
  return n;
}

// 選び済みで敵を対象にする技なら、相手をタップするだけで選び直せるよう対象待ちにする。
// 味方を対象にする技は対象待ちにしない(味方の札のタップをキャラの切り替えに使うため)
const pendingOf = (state, p, picks, i, stage) => {
  const id = p.order[i];
  const pk = stage ? picks[id]?.second : picks[id];
  if (!pk || !pk.target) return null;
  return skillsOf(getUnit(state, id))[pk.skill].target === 'enemy' ? pk.skill : null;
};

function confirm(state, p, id, skill, target) {
  const u = getUnit(state, id);
  let picks;
  if (p.stage) picks = { ...p.picks, [id]: { ...p.picks[id], second: { skill, target } } };
  else {
    const old = p.picks[id]?.second;
    const keep = old && !(old.skill === 3 && skill === 3) && usable(state, u, old.skill, u.mp - costOf(u, skill));
    picks = { ...p.picks, [id]: keep ? { skill, target, second: old } : { skill, target } };
  }
  if (skillsOf(u)[skill].kind === 'parcel') picks[id].delay = p.delays?.[id] ?? 2;
  if (p.carried?.[id] && picks[id].skill === 3) {
    const anchors = { ...p.anchors }, carried = { ...p.carried };
    dropCarried(anchors, carried, picks);
    p = { ...p, anchors, carried };
  }
  let last = p.last || {};
  if (target) {
    const kind = kindOf(skillsOf(u)[skill]);
    last = { ...last, [id]: { ...last[id], [kind]: target } };
  }
  if (!p.stage && needsSecond(state, id)) {   // スモール: 同じキャラの2回目へ
    return { ...p, picks, last, stage: 1, pendingSkill: pendingOf(state, p, picks, p.index, 1) };
  }
  if (skillsOf(u)[skill].kind === 'ban') {
    picks[id].ban = defaultBan(getUnit(state, target));
    return { ...p, picks, last, pendingSkill: skill };
  }
  return advance(state, p, picks, last);
}

export function setBan(state, p, id, ban) {
  const pk = p.picks[id];
  if (id !== currentUnit(p) || pk?.ban == null || ![0, 1, 2].includes(ban)) return p;
  return advance(state, p, { ...p.picks, [id]: { ...pk, ban } }, p.last);
}

function advance(state, p, picks, last) {
  const index = nextIndex(p.order, picks, p.index);
  return { ...p, picks, last, index, stage: 0, pendingSkill: pendingOf(state, p, picks, index, 0) };
}

// 選ぶキャラを切り替える(選び済みでもよい。選び直すと上書き)。
// 対象のある技を選び済みなら、そのまま対象を選び直せるよう対象待ちにする
export function focus(state, p, unitId) {
  const i = p.order.indexOf(unitId);
  if (i < 0) return p;
  const stage = stageFor(state, p.picks, unitId);
  return { ...p, index: i, stage, pendingSkill: pendingOf(state, p, p.picks, i, stage) };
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
  if (!needsTarget(skill, state, p.side) && p.pendingSkill === index) return confirm(state, p, id, index, null);
  return { ...p, pendingSkill: index };
}

// 選んでいる技が対象のない技なら null、単体技なら候補
const pendingTargetSkill = (state, p) => {
  const id = currentUnit(p);
  if (!id || p.pendingSkill === null) return null;
  const skill = skillsOf(getUnit(state, id))[p.pendingSkill];
  return needsTarget(skill, state, p.side) ? skill : null;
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

// 時間指定便の届くターンを選ぶ(技を押して対象を待っている間も、選び済みでもよい)
export const parcelSkillOf = (state, p, unitId) => {
  const u = getUnit(state, unitId);
  const k = unitId === currentUnit(p) && p.pendingSkill !== null ? p.pendingSkill : p.picks[unitId]?.skill;
  return u && k != null && skillsOf(u)[k]?.kind === 'parcel';
};
export const delayOf = (p, unitId) => p.delays?.[unitId] ?? 2;
export function setDelay(state, p, unitId, delay) {
  if (!parcelSkillOf(state, p, unitId)) return p;
  const n = [1, 2, 3].includes(delay) ? delay : 2;
  const pk = p.picks[unitId];
  const picks = pk && skillsOf(getUnit(state, unitId))[pk.skill].kind === 'parcel' ? { ...p.picks, [unitId]: { ...pk, delay: n } } : p.picks;
  return { ...p, picks, delays: { ...p.delays, [unitId]: n } };
}
