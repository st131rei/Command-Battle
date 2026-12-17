import { costumeImg } from '../data/cosmetics.js';
import { CHARACTERS } from '../data/characters.js';
import { maxStatsOf } from './growth.js';

// 古いページのゲストが知らないキャラを送ってきてもホストが止まらないように確かめる。
// ステータスは理論値(Lv50・覚醒5・上限まで)を超えたらはじく(セーブを書き換えて無敵にならないように)
const STAT_KEYS = ['hp', 'mp', 'atk', 'def', 'spd', 'foc'];
// オンライン対戦では深層解放を使わない(2026-12-17)ので、深層の分は理論値に入れず、特別な効果(deep)も通さない
const withinMax = f => { const m = maxStatsOf(f.charId); return Object.keys(m).every(k => !(k in f.stats) || f.stats[k] <= m[k] + 1); };
export const knownFighter = f => Object.hasOwn(CHARACTERS, f.charId) && !CHARACTERS[f.charId].hidden
  && STAT_KEYS.every(k => typeof f.stats[k] === 'number' && Number.isFinite(f.stats[k]) && f.stats[k] >= 0)
  && withinMax(f) && f.deep === undefined
  && (f.costume === undefined || !!costumeImg(f.costume, f.charId));   // コスチュームはそのカード用のものだけ
