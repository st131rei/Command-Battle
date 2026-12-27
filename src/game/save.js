import { DEEP, RANKS } from '../data/deep.js';
import { normalizeDeep, isSpecial } from './deep.js';
import { CHARACTERS } from '../data/characters.js';
import { stonesSpent } from './awaken.js';
import { normalizeProfile } from './profile.js';
import { normalizeCosmetics } from './shop.js';
import { normalizeTower } from './tower.js';
import { normalizeEvents } from './event.js';
import { normalizeLoginBonus } from './login-bonus.js';
import { isObj } from '../data/is.js';

// セーブデータ: 形・端末への保存・書き出し/読み込み(DOM に触れない)
export const SAVE_KEY = 'cb-save2';   // 2026-12-13 仮キャラのデータを消すため cb-save から変更
export const SAVE_VERSION = 1;
export const PULL_COST = 10;        // 1回 = 10 石
export const START_STONES = 1000;   // 100連分
const PREFIX = 'CB1:';

export const newSave = () => ({ v: 1, stones: START_STONES, candy: 0, drops: 0, roster: {}, teams: [], mpRefunded: true, awakenStones: {}, shards: 0, awakenRefunded: true, ...normalizeProfile({}) });

const intIn = (x, lo, hi, dflt) => (Number.isInteger(x) && x >= lo && x <= hi ? x : dflt);
const clampInt = (x, lo, hi, dflt) => (Number.isInteger(x) ? Math.min(hi, Math.max(lo, x)) : dflt);

const POINT_KEYS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];
function normalizePoints(p) {
  const r = isObj(p) ? p : {};
  return Object.fromEntries(POINT_KEYS.map(k => [k, intIn(r[k], 0, Number.MAX_SAFE_INTEGER, 0)]));
}
export const newOwned = () => ({ awaken: 0, exp: 0, points: normalizePoints() });

export const addStone = (sv, cid, n) => ({ ...sv, awakenStones: { ...(sv.awakenStones || {}), [cid]: (sv.awakenStones?.[cid] || 0) + n } });
export const grantCharacter = (save, id) => save.roster[id]
  ? addStone(save, id, 1)
  : { ...save, roster: { ...save.roster, [id]: newOwned() } };

function normalizeOwned(o) {
  const { affection, deep, ...r } = isObj(o) ? o : {};   // 愛情度は廃止(2026-12-13)。古いデータからは捨てる
  const d = normalizeDeep(deep);   // 深層解放(2026-12-15)。未解放だけなら項目を作らない
  return {
    ...r,   // 新しい版で足された項目は残す
    awaken: clampInt(r.awaken, 0, 5, 0),
    exp: intIn(r.exp, 0, Number.MAX_SAFE_INTEGER, 0),
    points: normalizePoints(r.points),
    ...(d ? { deep: d } : {}),
  };
}

// 欠けた項目・おかしな値を初期値で埋める。知らない項目やキャラは消さない
// (新しい版のデータを古い版のページが読んで書き戻しても、育成やキャラが消えないように)
// プレゼントBOXに積む品物(2026-12-25 レイドの順位の報酬など)。数は0以上の整数
const ITEM_KEYS = ['stones', 'drops', 'someday', 'ssrTicket'];
export const normalizeItems = raw => Object.fromEntries(ITEM_KEYS.map(k => [k, intIn(isObj(raw) ? raw[k] : 0, 0, Number.MAX_SAFE_INTEGER, 0)]));
// 同じ id が2つあれば先のほうだけ残す(二重に受け取れないように)
const normalizeBoxGifts = raw => (Array.isArray(raw) ? raw : [])
  .filter(g => isObj(g) && typeof g.id === 'string' && g.id && typeof g.title === 'string')
  .filter((g, i, all) => all.findIndex(x => x.id === g.id) === i)
  .map(g => ({ id: g.id, title: g.title.slice(0, 40), items: normalizeItems(g.items) }));
const uniqueIds = ids => [...new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [])];

export function normalize(raw) {
  if (!isObj(raw)) return null;
  const roster = {};
  let refund = 0;
  if (isObj(raw.roster)) {
    for (const [id, o] of Object.entries(raw.roster)) {
      if (id === '__proto__' || CHARACTERS[id]?.hidden) continue;   // 仮キャラは消す
      // 旧形式の普通のマスは normalizeOwned で消える前に解放費を返す。
      if (Array.isArray(o?.deep)) {
        o.deep.slice(0, DEEP.slots).forEach((tile, i) => {
          if (!isSpecial(i) && RANKS.includes(tile?.rank) && !DEEP.STATS.includes(tile.stat)) {
            refund += DEEP.cost.normal.unlock;
          }
        });
      }
      roster[id] = normalizeOwned(o);
    }
  }
  // 2026-12-14 MP を半分にした: それまでに MP へ振ったポイントは1度だけ返す(未振りに戻す)
  if (raw.mpRefunded !== true) for (const o of Object.values(roster)) o.points = { ...o.points, mp: 0 };
  // 覚醒石(キャラごと)。知らないキャラの分も消さない
  const awakenStones = {};
  if (isObj(raw.awakenStones)) for (const [id, n] of Object.entries(raw.awakenStones)) if (id !== '__proto__' && Number.isInteger(n) && n > 0) awakenStones[id] = n;
  // 2026-12-14 覚醒を手動にした: それまでに自動で覚醒していたキャラは覚醒0に戻し、使った分の覚醒石を1度だけ返す
  if (raw.awakenRefunded !== true) {
    for (const [id, o] of Object.entries(roster)) {
      if (o.awaken > 0) { awakenStones[id] = (awakenStones[id] || 0) + stonesSpent(o.awaken); o.awaken = 0; }
    }
  }
  return {
    ...raw,
    v: Number.isInteger(raw.v) && raw.v > SAVE_VERSION ? raw.v : SAVE_VERSION,
    // 石が壊れていたら 0(最初の 1000 個をもう一度もらえないように)。項目が無い新しいデータだけ最初の石
    stones: 'stones' in raw ? intIn(raw.stones, 0, Number.MAX_SAFE_INTEGER, 0) : START_STONES,
    candy: intIn(raw.candy, 0, Number.MAX_SAFE_INTEGER, 0),
    drops: Math.min(Number.MAX_SAFE_INTEGER, intIn(raw.drops, 0, Number.MAX_SAFE_INTEGER, 0) + refund),   // 深層の雫(2026-12-15)
    roster,
    teams: Array.isArray(raw.teams) ? raw.teams : [],
    mpRefunded: true,
    awakenStones,
    ...('gifts' in raw ? { gifts: uniqueIds(raw.gifts) } : {}),
    ...('giftsSeen' in raw ? { giftsSeen: uniqueIds(raw.giftsSeen) } : {}),
    ...('boxGifts' in raw ? { boxGifts: normalizeBoxGifts(raw.boxGifts) } : {}),
    // チケット(2026-12-25): someday = いつかのチケット、ssr = SSR確定交換チケット
    ...('tickets' in raw ? { tickets: { someday: intIn(raw.tickets?.someday, 0, Number.MAX_SAFE_INTEGER, 0), ssr: intIn(raw.tickets?.ssr, 0, Number.MAX_SAFE_INTEGER, 0) } } : {}),
    shards: intIn(raw.shards, 0, Number.MAX_SAFE_INTEGER, 0),
    awakenRefunded: true,
    ...normalizeProfile(raw),   // プロフィール・プレイヤーランク・勝敗(2026-12-14)
    // ショップの見た目(2026-12-16)。項目が無い古いセーブには作らない(読むときに cosmeticsOf で空にする)
    ...('cosmetics' in raw ? { cosmetics: normalizeCosmetics(raw.cosmetics) } : {}),
    // イベントの進み具合(2026-12-16)。同じく項目が無ければ作らない
    ...('tower' in raw ? { tower: normalizeTower(raw.tower) } : {}),
    ...('events' in raw ? { events: normalizeEvents(raw.events) } : {}),
    ...('loginBonus' in raw ? { loginBonus: normalizeLoginBonus(raw.loginBonus) } : {}),
  };
}

export function loadSave(storage) {
  try {
    const text = storage?.getItem(SAVE_KEY);
    if (!text) return newSave();
    try { return normalize(JSON.parse(text)) || newSave(); }
    catch {
      // 読めないデータは、上書きする前に別の場所へ残す(あとで直せるように)
      try { if (!storage.getItem(SAVE_KEY + '-broken')) storage.setItem(SAVE_KEY + '-broken', text); } catch { /* 無視 */ }
      return newSave();
    }
  } catch {
    return newSave();
  }
}
// 新しい版のページで保存されている(この古いページでは保存できない)
export const newerSaved = storage => { try { return storedVersion(storage) > SAVE_VERSION; } catch { return false; } };

// 今の版が知っているキャラだけ(画面・バトルで使う)
export const ownedIds = save => Object.keys(save.roster).filter(id => Object.hasOwn(CHARACTERS, id));

const storedVersion = storage => {
  try { return JSON.parse(storage.getItem(SAVE_KEY) || '{}')?.v || 0; } catch { return 0; }
};

export function writeSave(storage, save) {
  try {
    if (!storage) return false;
    if (save.v > SAVE_VERSION || storedVersion(storage) > SAVE_VERSION) return false;   // 新しい版のデータは古い版で上書きしない
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function exportSave(save) {
  const bytes = new TextEncoder().encode(JSON.stringify(save));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return PREFIX + btoa(bin);
}

export function importSave(text) {
  const t = typeof text === 'string' ? text.trim() : '';
  if (!t.startsWith(PREFIX) || t.length === PREFIX.length) return { ok: false, error: 'Ursula Stars のデータではありません' };
  try {
    const bin = atob(t.slice(PREFIX.length));
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
    const save = normalize(JSON.parse(json));
    if (!save || JSON.parse(json).v !== 1) return { ok: false, error: 'データの形が違います' };
    return { ok: true, save };
  } catch {
    return { ok: false, error: 'データが壊れているか、途中で切れています' };
  }
}

export const addStones = (save, n) => ({ ...save, stones: save.stones + n });
