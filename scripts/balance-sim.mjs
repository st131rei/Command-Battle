// 自動対戦でキャラごとの勝率を出す: node scripts/balance-sim.mjs [試合数]
// 自動対戦: ランダム編成(同じ友人なし)、各キャラは「使える技からランダム、必殺が撃てれば撃つ」
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS } = await import(R + 'data/characters.js');
const { createBattle, aliveUnits, enemySide, skillsOf, canUseSkill } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);
const rng = makeRng(12345);
const pickTeam = () => { const t = []; const fr = new Set(); while (t.length < 3) { const id = ids[Math.floor(rng() * ids.length)]; if (fr.has(CHARACTERS[id].friend)) continue; fr.add(CHARACTERS[id].friend); t.push(id); } return t; };
const f = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
const stat = {}; for (const id of ids) stat[id] = { g: 0, w: 0 };
const traitStat = {}; let turnsSum = 0, games = 0;
const N = +process.argv[2] || 4000;
for (let g = 0; g < N; g++) {
  const A = pickTeam(), B = pickTeam();
  let s = createBattle(A.map(f), B.map(f));
  let t = 0;
  while (!s.winner && t < 60) {
    const cmds = {};
    for (const side of ['A', 'B']) for (const u of aliveUnits(s, side)) {
      const sk = skillsOf(u);
      let i = canUseSkill(u, 3) ? 3 : [0, 1, 2].filter(k => canUseSkill(u, k))[Math.floor(rng() * 3)] ?? 0;
      if (!canUseSkill(u, i)) i = 0;
      const tg = sk[i].target === 'enemy' ? aliveUnits(s, enemySide(side)) : sk[i].target === 'ally' ? aliveUnits(s, side) : [];
      cmds[u.id] = { skill: i, target: tg.length ? tg[Math.floor(rng() * tg.length)].id : null };
    }
    s = resolveTurn(s, cmds, rng).state; t++;
  }
  turnsSum += t; games++;
  for (const id of A) { stat[id].g++; if (s.winner === 'A') stat[id].w++; }
  for (const id of B) { stat[id].g++; if (s.winner === 'B') stat[id].w++; }
}
console.log('平均ターン', (turnsSum / games).toFixed(1));
const rows = ids.map(id => [id, CHARACTERS[id].trait, (100 * stat[id].w / stat[id].g).toFixed(1)]).sort((a, b) => b[2] - a[2]);
for (const r of rows) console.log(r.join('\t'));
const tr = {}; for (const [id, t, w] of rows) (tr[t] ||= []).push(+w);
for (const [t, ws] of Object.entries(tr)) console.log('特性', t, ws.length, (ws.reduce((a, b) => a + b) / ws.length).toFixed(1));
