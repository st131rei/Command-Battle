import { costumeImg } from '../data/cosmetics.js';
import { CHARACTERS } from '../data/characters.js';
import { maxStatsWithDeep } from './growth.js';
import { DEEP } from '../data/deep.js';

// 古いページのゲストが知らないキャラを送ってきてもホストが止まらないように確かめる。
// ステータスは理論値(Lv50・覚醒5・上限まで)を超えたらはじく(セーブを書き換えて無敵にならないように)
const STAT_KEYS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];
// 深層解放(2026-12-15)の分も理論値に入れる。特別な効果は知っている種類で、2マス分の SSR まで
const withinMax = f => { const m = maxStatsWithDeep(f.charId); return Object.keys(m).every(k => !(k in f.stats) || f.stats[k] <= m[k] + 1); };
const okDeep = d => d === undefined || (!!d && typeof d === 'object' && !Array.isArray(d) && Object.entries(d).every(([k, v]) =>
  Object.hasOwn(DEEP.kinds, k) && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= DEEP.special.length * DEEP.kinds[k].SSR + 1e-9)
  // 特別なマスは 2 つ: 種類ごとに最低何マス要るかを足して、2 を超えたらはじく
  && Object.entries(d).reduce((a, [k, v]) => a + Math.ceil(v / DEEP.kinds[k].SSR - 1e-9), 0) <= DEEP.special.length);
export const knownFighter = f => Object.hasOwn(CHARACTERS, f.charId) && !CHARACTERS[f.charId].hidden
  && STAT_KEYS.every(k => typeof f.stats[k] === 'number' && Number.isFinite(f.stats[k]) && f.stats[k] >= 0)
  && withinMax(f) && okDeep(f.deep)
  && (f.costume === undefined || !!costumeImg(f.costume, f.charId));   // コスチュームはそのカード用のものだけ
