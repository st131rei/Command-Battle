import { addStones } from './save.js';
import { levelDown } from './growth.js';
import { recordBattle, resultOf, rankText } from './profile.js';

// バトルの勝ち負け(練習・オンライン対戦共通)
// 勝ち: 生き残った人数で石。負け: 何もなし(LOSE_LEVELS が 0 より大きければ出たキャラの Lv を下げる)。引き分け: 何もなし
export const WIN_STONES = { 3: 100, 2: 65, 1: 30 };
export const LOSE_LEVELS = 0;   // 負けて下がる Lv。2026-12-13 ユーザーの指示でやめた(前は 5)

// ids: 自分の側で出たキャラ(手持ちの id)。alive: 自分の側で生き残った人数。
// stoneMult: 石の倍率(CPU戦は CPU の Lv で変わる。オンライン対戦は 1)
export function applyOutcome(save0, { ids, winner, mySide, alive, stoneMult = 1 }) {
  const save = clearMatch(save0);   // 決着したので「対戦中」の印を消す
  if (winner === 'draw' || !winner) return { save, stones: 0, levelDown: 0 };
  if (winner === mySide) {
    const stones = Math.round(Math.round((WIN_STONES[alive] ?? 0) * stoneMult * 1e6) / 1e6);   // 掛け算の誤差(14.4999…)で1つ減らないように
    return { save: addStones(save, stones), stones, levelDown: 0 };
  }
  if (!LOSE_LEVELS) return { save, stones: 0, levelDown: 0 };
  let next = save;
  for (const id of ids) next = levelDown(next, id, LOSE_LEVELS);
  return { save: next, stones: 0, levelDown: LOSE_LEVELS };
}

// 途中切断は負け: 対戦を始めたら印を付け、決着で消す。印が残ったまま次に開いたら負けにする
// mode: 勝敗の記録の種類(profile.js の MODES)。途中で終わったらその種類の負けにする(経験値なし)
// id: その対戦の印(タブをまたいで、同じ対戦を二重に記録しないように)
export const startMatch = (save, ids, mode = '', id = '') => ({ ...save, pendingMatch: { ids: [...ids], ...(mode ? { mode } : {}), ...(id ? { id } : {}) } });
// 対戦中のタブは LIVE に { id, at } を数秒おきに書く。新しいうちは、ほかのタブがその対戦を負けにしない
export const LIVE_MS = 15000;
export const matchLive = (save, live, now) => !!save.pendingMatch?.id && !!live && live.id === save.pendingMatch.id
  && typeof live.at === 'number' && now - live.at < LIVE_MS;
export function clearMatch(save) {
  if (!('pendingMatch' in save)) return save;
  const { pendingMatch, ...rest } = save;
  return rest;
}
// 起動時に呼ぶ。前回の対戦が途中で終わっていたら負けにする
export function settlePending(save) {
  const p = save.pendingMatch;
  if (!p) return { save, note: '' };
  const ids = Array.isArray(p.ids) ? p.ids.filter(x => typeof x === 'string') : [];
  const r = applyOutcome(save, { ids, winner: 'B', mySide: 'A', alive: 0 });
  const t = outcomeText(r);
  if (typeof p.mode === 'string') r.save = recordBattle(r.save, p.mode, 'lose', { surrendered: true }).save;
  return { save: r.save, note: `前回の対戦が途中で終わったので負けになりました${t ? `(${t})` : ''}` };
}

// 結果画面に出す1行
export function outcomeText(r) {
  if (r.stones) return `星片 +${r.stones}`;
  if (r.levelDown) return `出たキャラの Lv −${r.levelDown}`;
  return '';
}

// 対戦の精算: 石・Lv(applyOutcome)と勝敗・ランク(recordBattle)をまとめて行い、結果画面の1行を返す(2026-12-16 main.js から出した)
export function settleBattle(save, { ids, winner, mySide, alive, stoneMult = 1, mode = 'cpu', surrendered = false }) {
  const r = applyOutcome(save, { ids, winner, mySide, alive, stoneMult });
  const k = recordBattle(r.save, mode, resultOf(winner, mySide), { surrendered });
  return { save: k.save, text: [outcomeText(r), rankText(k)].filter(Boolean).join('・') };
}
