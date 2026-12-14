// CPU戦の Lv ごとの戦闘力の差(gap)を測る: node scripts/cpu-calibrate.mjs [1回の試合数]
// 自分 = いろいろな育ち方のランダムなチームを「賢く動く」CPU で動かしたもの(人のつもり)。
// 相手 = buildCpuTeam(自分の合計 + gap) を、その Lv の賢さで動かす。自分の勝率が target になる gap を二分探索で探す
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS } = await import(R + 'data/characters.js');
const { createBattle } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');
const { statsOf, expAt, pointsTotal, STAT_KEYS } = await import(R + 'game/growth.js');
const { powerOf } = await import(R + 'game/power.js');
const { CPU_LEVELS, buildCpuTeam } = await import(R + 'game/cpu.js');

const N = +process.argv[2] || 500;
const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);
const rng = makeRng(77);
const pickTeam = () => { const t = []; const fr = new Set(); while (t.length < 3) { const id = ids[Math.floor(rng() * ids.length)]; if (fr.has(CHARACTERS[id].friend)) continue; fr.add(CHARACTERS[id].friend); t.push(id); } return t; };
const randOwn = () => {
  const L = 1 + Math.floor(rng() * 50); const own = { exp: expAt(L), awaken: Math.floor(rng() * 3), points: {} };
  let n = pointsTotal(own.exp);
  while (n-- > 0) { const k = STAT_KEYS[Math.floor(rng() * 6)]; own.points[k] = (own.points[k] || 0) + 1; }
  return own;
};
// 試合用の自分のチームを先に作っておく(どの Lv・gap でも同じ顔ぶれで比べる)
const mine = Array.from({ length: N }, () => pickTeam().map(id => { const o = randOwn(); return { charId: id, stats: statsOf(id, o), p: powerOf(id, o) }; }));

function winRate(level, gap) {
  const { smart, band } = CPU_LEVELS[level - 1];
  let w = 0;
  for (const me of mine) {
    const total = me.reduce((a, f) => a + f.p, 0);
    const foe = buildCpuTeam(total + gap, rng, { band });
    let s = createBattle(me.map(({ charId, stats }) => ({ charId, stats })), foe), t = 0;
    while (!s.winner && t < 60) { s = resolveTurn(s, { ...cpuCommands(s, 'A', rng, { smart: 1 }), ...cpuCommands(s, 'B', rng, { smart }) }, rng).state; t++; }
    w += s.winner === 'A' ? 1 : s.winner === 'B' ? 0 : 0.5;
  }
  return w / N;
}

const out = [];
for (let L = 1; L <= CPU_LEVELS.length; L++) {
  const { target } = CPU_LEVELS[L - 1];
  // Lv の順に強くするため、gap は前の Lv より 20 以上大きい範囲で探す
  let lo = out.length ? out.at(-1) + 20 : -1200, hi = Math.max(lo + 100, 1500);
  for (let it = 0; it < 7; it++) {
    const mid = (lo + hi) / 2;
    if (winRate(L, mid) > target) lo = mid; else hi = mid;
  }
  const gap = Math.max(out.length ? out.at(-1) + 20 : -Infinity, Math.round((lo + hi) / 2 / 10) * 10);
  const check = winRate(L, gap);
  out.push(gap);
  console.error(`Lv${L} smart ${CPU_LEVELS[L - 1].smart} gap ${gap} → 自分の勝率 ${(100 * check).toFixed(0)}% (目安 ${(100 * target).toFixed(0)}%)`);
}
console.log(JSON.stringify(out));
