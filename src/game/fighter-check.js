import { costumeImg } from '../data/cosmetics.js';
import { CHARACTERS } from '../data/characters.js';
import { DEEP } from '../data/deep.js';
import { maxStatsWithDeep, maxStatsOf, STAT_KEYS } from './growth.js';

// 古いページのゲストが知らないキャラを送ってきてもホストが止まらないように確かめる。
// ステータスは理論値(Lv50・覚醒5・上限まで)を超えたらはじく(セーブを書き換えて無敵にならないように)
// 同じ効果の合計を作るのに必要な最少マス数を求め、全種類で特別なマスに収まるか確かめる。
function validEffects(effects) {
  if (!effects || typeof effects !== 'object' || Array.isArray(effects)) return false;
  let slots = 0;
  for (const [kind, value] of Object.entries(effects)) {
    if (!Object.hasOwn(DEEP.kinds, kind)) return false;
    const values = Object.values(DEEP.kinds[kind]);
    if (values.includes(value)) slots++;
    else if (values.some(a => values.some(b => a + b === value))) slots += 2;
    else return false;
  }
  return slots > 0 && slots <= DEEP.special.length;
}

function withinMax(f, deep) {
  const max = deep ? maxStatsWithDeep(f.charId) : maxStatsOf(f.charId);
  return STAT_KEYS.every(k => !(k in f.stats) || f.stats[k] <= max[k] + 1);   // 丸めの分 +1
}

export const knownFighter = (f, { deep = false } = {}) => Object.hasOwn(CHARACTERS, f.charId) && !CHARACTERS[f.charId].hidden
  && STAT_KEYS.every(k => typeof f.stats[k] === 'number' && Number.isFinite(f.stats[k]) && f.stats[k] >= 0)
  && withinMax(f, deep) && (f.deep === undefined || (deep && validEffects(f.deep)))
  && (f.costume === undefined || !!costumeImg(f.costume, f.charId));   // コスチュームはそのカード用のものだけ
