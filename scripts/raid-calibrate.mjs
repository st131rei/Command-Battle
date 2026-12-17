// 強敵戦の目盛り(2026-12-16): 育て具合ごとに、強敵 Lv1〜N を倒すのに何回挑むか・1回のダメージとメダルを自動対戦で測る
// 使い方: node scripts/raid-calibrate.mjs [人数=40] [Lv=10]
// 目標(設計書 §4.3): 中くらい(Lv30・覚醒1)で Lv1 は2回、Lv5 は3〜4回、Lv10 は6回以上
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS, regularIds } = await import(R + 'data/characters.js');
const { createBattle } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');
const { autoOwn } = await import(R + 'game/cpu.js');
const { statsOf } = await import(R + 'game/growth.js');
const { EVENTS } = await import(R + 'data/events.js');
const { bossFighter, medalsFor } = await import(R + 'game/event.js');

const N = +process.argv[2] || 40, MAXLV = +process.argv[3] || 10;
const ev = EVENTS[0];
const rng = makeRng(2026);
const ids = regularIds();
const pickTeam = () => { const t = [], fr = new Set(); while (t.length < 3) { const id = ids[Math.floor(rng() * ids.length)]; if (fr.has(CHARACTERS[id].friend)) continue; fr.add(CHARACTERS[id].friend); t.push(id); } return t; };

function attempt(team, lv, hp) {
  let s = createBattle(team, [{ ...bossFighter(ev, lv), hp }], { lastTurn: ev.maxTurns, raid: true });
  while (!s.winner) s = resolveTurn(s, { ...cpuCommands(s, 'A', rng, { smart: 1 }), ...cpuCommands(s, 'B', rng, { smart: 1 }) }, rng).state;
  const b = s.units.find(u => u.side === 'B');
  return { killed: s.winner === 'A', damage: s.winner === 'A' ? hp : hp - b.hp, turns: s.turn - 1 };
}

for (const [label, level, awaken] of [['弱め(Lv15・覚醒0)', 15, 0], ['中くらい(Lv30・覚醒1)', 30, 1], ['強い(Lv50・覚醒3)', 50, 3]]) {
  const tries = Array(MAXLV + 1).fill(0); let dmg = 0, att = 0, medals = 0, turns = 0;
  for (let p = 0; p < N; p++) {
    const team = pickTeam().map(id => ({ charId: id, stats: statsOf(id, autoOwn(id, level, awaken)) }));
    for (let lv = 1; lv <= MAXLV; lv++) {
      let hp = bossFighter(ev, lv).stats.hp, n = 0;
      while (hp > 0 && n < 40) {
        const r = attempt(team, lv, hp); n++; att++; dmg += r.damage; turns += r.turns;
        medals += medalsFor({ roster: {} }, ev, { damage: r.damage, killed: r.killed, ids: [] }).total;
        hp = r.killed ? 0 : hp - r.damage;
      }
      tries[lv] += n;
    }
  }
  console.log(`${label}: 1回の平均ダメージ ${Math.round(dmg / att)}・平均メダル ${(medals / att).toFixed(1)}・平均ターン ${(turns / att).toFixed(1)}`);
  console.log('  倒すまでの回数(平均) ' + tries.slice(1).map((t, i) => `Lv${i + 1}:${(t / N).toFixed(1)}`).join(' '));
}
