// 固定戦闘力の CPU に対する育成段階ごとの勝率・平均ターン・勝利時の生存人数を測る。
// node scripts/cpu-calibrate.mjs [試合数(既定300)] [--hard]  裏も全 Lv 測るときは --hard
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS } = await import(R + 'data/characters.js');
const { createBattle, aliveUnits } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');
const { statsOf } = await import(R + 'game/growth.js');
const { autoOwn, CPU_MAX, buildCpuTeam } = await import(R + 'game/cpu.js');
const { practiceLevel } = await import(R + 'game/practice.js');
const { rollTile, deepEffects } = await import(R + 'game/deep.js');
const { DEEP } = await import(R + 'data/deep.js');

const args = process.argv.slice(2);
const N = Number(args.find(a => a !== '--hard') ?? 300);
if (!Number.isSafeInteger(N) || N < 1) throw Error('試合数は正の整数');
const rng = makeRng(2026);
const ids = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
const teams = Array.from({ length: N }, () => {
  const members = new Map();
  while (members.size < 3) {
    const id = ids[Math.floor(rng() * ids.length)];
    const friend = CHARACTERS[id].friend;
    if (!members.has(friend)) members.set(friend, id);
  }
  return [...members.values()];
});

const stages = [
  ['未育成', 1, 0], ['中間', 25, 2], ['最大', 50, 5], ['最大＋深層', 50, 5, true],
].map(([stage, level, awaken, deep]) => {
  const mine = teams.map(team => team.map(charId => {
    const own = autoOwn(charId, level, awaken);
    if (deep) own.deep = Array.from({ length: DEEP.slots }, (_, i) => rollTile(rng, i));
    return { charId, stats: statsOf(charId, own), deep: deep ? deepEffects(own) : undefined };
  }));
  return { stage, mine };
});

function measure(mine, lvl) {
  let wins = 0, draws = 0, total = 0;
  const left = [0, 0, 0, 0];
  for (const me of mine) {
    let state = createBattle(me, buildCpuTeam(lvl.power, rng, lvl));
    for (let turn = 0; !state.winner && turn < 60; turn++) {
      const a = cpuCommands(state, 'A', rng, { smart: 1 });
      const b = cpuCommands(state, 'B', rng, { smart: lvl.smart });
      state = resolveTurn(state, { ...a, ...b }, rng).state;
      total++;
    }
    if (state.winner === 'A') {
      wins++;
      left[aliveUnits(state, 'A').length]++;
    } else if (state.winner !== 'B') draws++;
  }
  const survivors = wins ? [3, 2, 1].map(k => (100 * left[k] / wins).toFixed(1)).join('/') : '—';
  return [(100 * (wins + draws / 2) / N).toFixed(1) + '%', (total / N).toFixed(2), survivors];
}

console.log('|段階|Lv|勝率|平均ターン|勝利時の生存人数(3/2/1人、%)|');
console.log('|---|---:|---:|---:|---:|');
for (const hard of args.includes('--hard') ? [false, true] : [false]) {
  for (const { stage, mine } of stages) {
    for (let lv = 1; lv <= CPU_MAX; lv++) {
      const result = measure(mine, practiceLevel(lv, hard));
      console.log('|' + [stage, hard ? '裏' + lv : lv, ...result].join('|') + '|');
    }
  }
}
