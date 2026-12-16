import { COSMETICS } from '../data/cosmetics.js';

// ショップ(2026-12-16): 見た目を飴で買う・使う(DOM に触れない)。勝敗に関わる値には触らない
// save.cosmetics = { owned: [id...], equip: { title, bg, mat } }。古いセーブには項目が無い(読むときに整える)
export const EQUIP_KINDS = ['title', 'bg', 'mat'];
const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const known = id => typeof id === 'string' && Object.hasOwn(COSMETICS, id);

export function normalizeCosmetics(raw) {
  const r = isObj(raw) ? raw : {};
  // 知らない品目(新しい版で買ったもの)も持ち物からは消さない
  const owned = Array.isArray(r.owned) ? [...new Set(r.owned.filter(id => typeof id === 'string' && id !== '__proto__'))] : [];
  const e = isObj(r.equip) ? r.equip : {};
  const equip = Object.fromEntries(EQUIP_KINDS.map(k => [k, known(e[k]) && COSMETICS[e[k]].kind === k && owned.includes(e[k]) ? e[k] : '']));
  return { owned, equip };
}
export const cosmeticsOf = save => normalizeCosmetics(save?.cosmetics);

// 売り場に出す品目(素材がそろったもの。交換所でだけ手に入るものは出さない)
export const shopItems = kind => Object.keys(COSMETICS).filter(id => {
  const c = COSMETICS[id];
  return c.kind === kind && c.ready !== false && c.source !== 'event';
});
export const owns = (save, id) => cosmeticsOf(save).owned.includes(id);

// 買う: 飴が足りない・持っている・売っていないときは同じ save
export function buyCosmetic(save, id) {
  if (!known(id)) return save;
  const c = COSMETICS[id];
  if (!shopItems(c.kind).includes(id) || owns(save, id) || (save.candy || 0) < c.price) return save;
  const cur = cosmeticsOf(save);
  return { ...save, candy: save.candy - c.price, cosmetics: { ...cur, owned: [...cur.owned, id] } };
}
// 交換所などで手に入れる(値段は呼ぶ側が払う)。持っていれば同じ save
export function grantCosmetic(save, id) {
  if (!known(id) || owns(save, id)) return save;
  const cur = cosmeticsOf(save);
  return { ...save, cosmetics: { ...cur, owned: [...cur.owned, id] } };
}

// 使う: id = '' で外す。持っていない・種類違いは同じ save
export function equipCosmetic(save, kind, id) {
  if (!EQUIP_KINDS.includes(kind)) return save;
  if (id !== '' && (!known(id) || COSMETICS[id].kind !== kind || !owns(save, id))) return save;
  const cur = cosmeticsOf(save);
  return { ...save, cosmetics: { ...cur, equip: { ...cur.equip, [kind]: id } } };
}
export const equipped = (save, kind) => cosmeticsOf(save).equip[kind] ?? '';
// 背景・プレイマットの CSS(background の値)。使っていなければ ''
export const cosmeticStyle = (save, kind) => { const id = equipped(save, kind); return id ? COSMETICS[id].css || '' : ''; };
// 使っている称号の文字。無ければ ''
export const titleText = save => { const id = equipped(save, 'title'); return id ? COSMETICS[id].text : ''; };
