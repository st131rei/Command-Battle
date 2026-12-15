import { DEEP } from '../data/deep.js';
import { deepEffects } from './deep.js';
import { CHARACTERS } from '../data/characters.js';
import { POWER_BASE, CHAR_RATING, STAT_VALUE } from '../data/power.js';
import { statsOf, STAT_KEYS } from './growth.js';
import { ownedIds } from './save.js';

// 戦闘力: 1000 + キャラの強さ + 育てて上がったステータスの値(目盛りは自動対戦から測ったもの: src/data/power.js)
// チームの戦闘力は3人の合計。合計が 400 違うと、勝つ見込みはおよそ 10:1
export function powerOfStats(charId, stats, deep = null) {
  const c = CHARACTERS[charId];
  if (!c || !stats) return 0;
  let v = POWER_BASE + (CHAR_RATING[charId] ?? 0);
  for (const k of STAT_KEYS) v += (STAT_VALUE[k] ?? 0) * ((stats[k] ?? c.base[k]) - c.base[k]);
  for (const [k, x] of Object.entries(deep || {})) v += (DEEP.power[k] ?? 0) * (typeof x === 'number' ? x : 0);   // 深層解放の特別な効果(仮の値)
  return Math.max(1, Math.round(v));
}

export const powerOf = (charId, own) => powerOfStats(charId, statsOf(charId, own), deepEffects(own));

// 手持ちを戦闘力の高い順に(同じなら SSR → SR、名前順)
export function byPower(save) {
  const ids = ownedIds(save);
  const p = Object.fromEntries(ids.map(id => [id, powerOf(id, save.roster[id])]));
  return ids.sort((a, b) => p[b] - p[a] ||
    (CHARACTERS[b].rank === 'SSR') - (CHARACTERS[a].rank === 'SSR') || CHARACTERS[a].name.localeCompare(CHARACTERS[b].name, 'ja'));
}

// チームの合計どうしから、勝つ見込み(0〜1)
export const winChance = (mine, theirs) => 1 / (1 + 10 ** ((theirs - mine) / 400));
