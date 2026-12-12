import { CHARACTERS } from '../data/characters.js';

// セーブデータ: 形・端末への保存・書き出し/読み込み(DOM に触れない)
export const SAVE_KEY = 'cb-save';
export const PULL_COST = 10;        // 1回 = 10 石
export const START_STONES = 1000;   // 100連分
export const BATTLE_REWARD = 100;   // 対戦1回で10連分
const PREFIX = 'CB1:';

export const newSave = () => ({ v: 1, stones: START_STONES, candy: 0, roster: {}, teams: [] });

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const intIn = (x, lo, hi, dflt) => (Number.isInteger(x) && x >= lo && x <= hi ? x : dflt);
const clampInt = (x, lo, hi, dflt) => (Number.isInteger(x) ? Math.min(hi, Math.max(lo, x)) : dflt);

function normalizeOwned(o) {
  const r = isObj(o) ? o : {};
  return {
    awaken: clampInt(r.awaken, 0, 5, 0),
    exp: intIn(r.exp, 0, Number.MAX_SAFE_INTEGER, 0),
    affection: intIn(r.affection, 0, 100, 100),
  };
}

// 欠けた項目・おかしな値を初期値で埋める(項目が増えても古いデータが読める)
export function normalize(raw) {
  if (!isObj(raw)) return null;
  const roster = {};
  if (isObj(raw.roster)) {
    for (const [id, o] of Object.entries(raw.roster)) if (Object.hasOwn(CHARACTERS, id)) roster[id] = normalizeOwned(o);
  }
  return {
    v: 1,
    stones: intIn(raw.stones, 0, Number.MAX_SAFE_INTEGER, START_STONES),
    candy: intIn(raw.candy, 0, Number.MAX_SAFE_INTEGER, 0),
    roster,
    teams: Array.isArray(raw.teams) ? raw.teams : [],
  };
}

export function loadSave(storage) {
  try {
    const text = storage?.getItem(SAVE_KEY);
    if (!text) return newSave();
    return normalize(JSON.parse(text)) || newSave();
  } catch {
    return newSave();
  }
}

export function writeSave(storage, save) {
  try {
    if (!storage) return false;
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
  if (!t.startsWith(PREFIX) || t.length === PREFIX.length) return { ok: false, error: 'Command-Battle のデータではありません' };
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
