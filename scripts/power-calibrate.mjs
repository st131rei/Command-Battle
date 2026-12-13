// 戦闘力の目盛りを自動対戦から測って src/data/power.js に書き出す: node scripts/power-calibrate.mjs [試合数の目安]
// 戦闘力 = 1000 + キャラの強さ(Lv1・振りなし) + Σ ステータス1あたりの値 × (今の値 − 元の値)
// 物差しはレーティング: チームの合計が 400 違うと、勝つ見込みはおよそ 10:1
import { writeFileSync } from 'node:fs';
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS } = await import(R + 'data/characters.js');
const { createBattle } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');
const { GROWTH, STAT_KEYS } = await import(R + 'game/growth.js');

const N = +process.argv[2] || 12000;
const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);
const rng = makeRng(2026);
const pickTeam = () => { const t = []; const fr = new Set(); while (t.length < 3) { const id = ids[Math.floor(rng() * ids.length)]; if (fr.has(CHARACTERS[id].friend)) continue; fr.add(CHARACTERS[id].friend); t.push(id); } return t; };
const play = (A, B) => {
  let s = createBattle(A, B), t = 0;
  while (!s.winner && t < 60) { s = resolveTurn(s, { ...cpuCommands(s, 'A', rng), ...cpuCommands(s, 'B', rng) }, rng).state; t++; }
  return s.winner === 'A' ? 1 : s.winner === 'B' ? 0 : 0.5;
};
const fighter = (id, add = {}) => ({ charId: id, stats: Object.fromEntries(STAT_KEYS.map(k => [k, CHARACTERS[id].base[k] + (add[k] || 0)])) });
const K = Math.log(10) / 400;

// 1) キャラの強さ: Lv1 同士の勝敗からロジスティック回帰(チームの合計の差 → 勝つ見込み)
const games = [];
for (let g = 0; g < N; g++) { const A = pickTeam(), B = pickTeam(); games.push({ A, B, y: play(A.map(id => fighter(id)), B.map(id => fighter(id))) }); }
const r = Object.fromEntries(ids.map(id => [id, 0]));
for (let it = 0; it < 400; it++) {
  const grad = Object.fromEntries(ids.map(id => [id, 0]));
  for (const { A, B, y } of games) {
    const d = A.reduce((a, id) => a + r[id], 0) - B.reduce((a, id) => a + r[id], 0);
    const e = y - 1 / (1 + Math.exp(-K * d));
    for (const id of A) grad[id] += e; for (const id of B) grad[id] -= e;
  }
  for (const id of ids) r[id] += 3000 * grad[id] / games.length;
  const mean = ids.reduce((a, id) => a + r[id], 0) / ids.length;
  for (const id of ids) r[id] -= mean;
}

// 2) ステータス1あたりの値: 片方のチーム全員の1つのステータスを振り20回分上げて、勝つ見込みの増え方を測る
const PTS = 20, M = Math.round(N / 3);
const per = {};
for (const k of STAT_KEYS) {
  const add = { [k]: PTS * GROWTH.perPoint[k] };
  let sum = 0, base = 0;
  for (let g = 0; g < M; g++) {
    const A = pickTeam(), B = pickTeam();
    const d0 = A.reduce((a, id) => a + r[id], 0) - B.reduce((a, id) => a + r[id], 0);
    sum += play(A.map(id => fighter(id, add)), B.map(id => fighter(id)));
    base += 1 / (1 + Math.exp(-K * d0));
  }
  const p = Math.min(0.99, Math.max(0.01, sum / M)), p0 = base / M;
  const gain = (Math.log(p / (1 - p)) - Math.log(p0 / (1 - p0))) / K;   // チーム全体のレーティングの増え
  per[k] = Math.max(0, gain / 3 / add[k]);
  console.error(k, 'win', (100 * p).toFixed(1), 'expected', (100 * p0).toFixed(1), 'per unit', per[k].toFixed(3));
}

const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
const out = `// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: ${new Date().toISOString().slice(0, 10)} / 試合数: ${N} + ${M}×${STAT_KEYS.length}
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = ${JSON.stringify(Object.fromEntries(ids.map(id => [id, Math.round(r[id])])), null, 2)};
// ステータス1あたりの値
export const STAT_VALUE = ${JSON.stringify(Object.fromEntries(STAT_KEYS.map(k => [k, round(per[k], 3)])), null, 2)};
`;
writeFileSync(new URL('../src/data/power.js', import.meta.url), out);
console.error('written src/data/power.js');
