// 自動対戦でキャラごとの勝率を出す: node scripts/balance-sim.mjs [試合数] [--managers]
import { MANAGERS, MANAGER_IDS, likes } from '../src/data/managers.js';
// 自動対戦: ランダム編成(同じ友人なし)、各キャラは「使える技からランダム、必殺が撃てれば撃つ」
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS } = await import(R + 'data/characters.js');
const { createBattle } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');
const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);
const choices = ['none', ...MANAGER_IDS];
const counters = keys => Object.fromEntries(keys.map(k => [k, { g: 0, w: 0 }]));
function record(counter, won) {
  counter.g++;
  if (won) counter.w++;
}
const rates = stats => Object.fromEntries(Object.entries(stats).map(([id, { g, w }]) =>
  [id, +(100 * w / g).toFixed(1)]));

export function runSim(N, seed = 12345, withManagers = false) {
const rng = makeRng(seed);
const pickTeam = () => { const t = []; const fr = new Set(); while (t.length < 3) { const id = ids[Math.floor(rng() * ids.length)]; if (fr.has(CHARACTERS[id].friend)) continue; fr.add(CHARACTERS[id].friend); t.push(id); } return t; };
const f = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
const stat = counters(ids), compatible = counters(ids), none = counters(ids), teachers = counters(choices);
const pickManager = () => choices[Math.floor(rng() * choices.length)];
let turnsSum = 0, games = 0;
for (let g = 0; g < N; g++) {
  const A = pickTeam(), B = pickTeam();
  const managers = withManagers ? { A: pickManager(), B: pickManager() } : undefined;
  let s = createBattle(A.map(f), B.map(f), { managers });
  let t = 0;
  while (!s.winner && t < 60) {
    const cmds = { ...cpuCommands(s, 'A', rng), ...cpuCommands(s, 'B', rng) };
    s = resolveTurn(s, cmds, rng).state; t++;
  }
  turnsSum += t; games++;
  for (const [side, team] of Object.entries({ A, B })) {
    const won = s.winner === side;
    const manager = managers?.[side];
    if (manager) record(teachers[manager], won);
    for (const id of team) {
      record(stat[id], won);
      if (manager === 'none') record(none[id], won);
      else if (manager && likes(manager, CHARACTERS[id].friend)) record(compatible[id], won);
    }
  }
}
return { avgTurns: +(turnsSum / games).toFixed(1), win: rates(stat),
  ...(withManagers && { managerWin: rates(teachers), compatibleWin: rates(compatible), noneWin: rates(none) }) };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href || process.argv[1]?.endsWith('balance-sim.mjs')) {
  const args = process.argv.slice(2);
  const { avgTurns, win, managerWin, compatibleWin, noneWin } =
    runSim(+args.find(a => a !== '--managers') || 4000, undefined, args.includes('--managers'));
  console.log('平均ターン', avgTurns);
  const rows = ids.map(id => [id, CHARACTERS[id].trait, win[id]]).sort((a, b) => b[2] - a[2]);
  for (const r of rows) console.log(r.join('\t'));
  const tr = {}; for (const [, t, w] of rows) (tr[t] ||= []).push(w);
  for (const [t, ws] of Object.entries(tr)) console.log('特性', t, ws.length, (ws.reduce((a, b) => a + b) / ws.length).toFixed(1));
  if (managerWin) {
    for (const id of choices) console.log('監督', MANAGERS[id]?.name ?? 'なし', managerWin[id]);
    console.log('キャラ\t相性あり(%)\t監督なし(%)');
    for (const [id] of rows) console.log([id, compatibleWin[id], noneWin[id]].join('\t'));
  }
}
