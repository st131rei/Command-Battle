// 調整用スクリプトの自動対戦: 両方とも CPU で、勝負がつくか maxTurns ターンまで回す。
// 毎ターン A の指示 → B の指示 → resolveTurn の順に rng を使う(作り直した数字が変わらないよう、この順を変えない)
import { resolveTurn } from '../src/battle/turn.js';
import { cpuCommands } from '../src/battle/ai.js';

export function autoPlay(state, rng, { smart = 0, maxTurns = Infinity } = {}) {
  let s = state;
  for (let t = 0; !s.winner && t < maxTurns; t++) {
    s = resolveTurn(s, { ...cpuCommands(s, 'A', rng, { smart }), ...cpuCommands(s, 'B', rng, { smart }) }, rng).state;
  }
  return s;
}
