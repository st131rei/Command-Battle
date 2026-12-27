import { cosmeticsOf } from './shop.js';
import { deepEffects } from './deep.js';
import { CHARACTERS, regularIds } from '../data/characters.js';
import { statsOf, levelOf } from './growth.js';

// 編成: 3人・3枠まで。保存された編成は読むたびに確かめる(DOM に触れない)
export const TEAM_SLOTS = 3;
const known = id => typeof id === 'string' && Object.hasOwn(CHARACTERS, id);

export function teamError(save, ids) {
  if (!Array.isArray(ids) || ids.length !== 3) return '3人選んでください';
  if (!ids.every(id => known(id) && save.roster[id])) return '持っていないキャラがいます';
  if (new Set(ids).size !== 3) return '同じキャラは入れられません';
  if (new Set(ids.map(id => CHARACTERS[id].friend)).size !== 3) return '同じ友人の SR と SSR は一緒に入れられません';
  return null;
}

export function teamsOf(save) {
  const raw = Array.isArray(save.teams) ? save.teams : [];
  return Array.from({ length: TEAM_SLOTS }, (_, i) => (teamError(save, raw[i]) ? null : [...raw[i]]));
}

export function setTeam(save, slot, ids) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TEAM_SLOTS || teamError(save, ids)) return save;
  // ほかの枠はそのまま(新しい版のキャラが入った枠を消さないように)
  const raw = Array.isArray(save.teams) ? save.teams : [];
  const teams = Array.from({ length: Math.max(TEAM_SLOTS, raw.length) }, (_, i) => raw[i] ?? null);
  teams[slot] = [...ids];
  return { ...save, teams };
}

export function setActive(save, slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TEAM_SLOTS) return save;
  return { ...save, activeTeam: slot };
}

// 未設定なら、保存されている最初の枠(どれも無ければ枠1)
export function activeSlot(save) {
  if (Number.isInteger(save.activeTeam) && save.activeTeam >= 0 && save.activeTeam < TEAM_SLOTS) return save.activeTeam;
  const i = teamsOf(save).findIndex(Boolean);
  return i < 0 ? 0 : i;
}

export function activeTeam(save) {
  if (save.activeTeam !== undefined && !Number.isInteger(save.activeTeam)) return null;
  return teamsOf(save)[activeSlot(save)];
}

// 深層解放の特別な効果は 0 でないものだけ deep に載せる(無ければ今までと同じ形)
const deepPayload = own => { const e = Object.entries(deepEffects(own)).filter(([, v]) => v > 0); return e.length ? Object.fromEntries(e) : null; };
// deep: false = 深層解放を使わない(ステータスの%も特別な効果も乗せない)
export const fightersOf = (save, ids, { deep: useDeep = true } = {}) => ids.map(id => {
  const own = useDeep ? save.roster[id] : { ...save.roster[id], deep: undefined };
  const f = { charId: id, stats: statsOf(id, own), level: levelOf(own.exp).level };
  const deep = deepPayload(own);
  const costume = cosmeticsOf(save).equip.costume?.[id];   // 使っているコスチューム(相手にも見せる)
  return { ...f, ...(deep ? { deep } : {}), ...(costume ? { costume } : {}) };
});
// オンライン対戦(部屋・フレンドのリアルタイム)では深層解放を使わない(2026-12-17 ユーザー指示)
export const onlineFightersOf = (save, ids) => fightersOf(save, ids, { deep: false });

// 練習の相手など: 遊べるキャラからランダムに3人(同じ友人は1人まで)
export function randomTeam(rng) {
  const ids = [];
  const pool = regularIds();
  while (ids.length < 3) {
    const id = pool[Math.floor(rng() * pool.length) % pool.length];
    if (!ids.some(x => CHARACTERS[x].friend === CHARACTERS[id].friend)) ids.push(id);
  }
  return ids;
}
