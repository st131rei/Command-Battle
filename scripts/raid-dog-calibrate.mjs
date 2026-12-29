// みんなで倒すレイド dog1 の目盛り(2026-12-25): 恒常キャラの編成(まつむら〈ドッグトレーナー〉なし/あり)が
// 1回の挑戦でボスに与えるダメージと、子分を2匹倒せた割合を自動対戦で測る
// 使い方: node scripts/raid-dog-calibrate.mjs [各条件の試行回数=1000]
// 目安(設計の Claude の判断): まつむらなしの中くらいで、1回あたりボス Lv1 の HP の約5%。maxPerWrite は1回の最大の2倍
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS, regularIds } = await import(R + 'data/characters.js');
const { createBattle } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');
const { autoOwn } = await import(R + 'game/cpu.js');
const { statsOf } = await import(R + 'game/growth.js');
const { EVENTS } = await import(R + 'data/events.js');
const { raidFoes, raidOptions, raidFullHp } = await import(R + 'game/raid.js');

const N = +process.argv[2] || 1000;
const ev = EVENTS.find(e => e.id === 'dog1');
console.log('各条件', N, '回・最大', ev.maxTurns, 'ターン');
console.log('| Lv | 弱点 | 育成 | まつむら | 平均ダメージ | HP比 | 最大 | 無防備 | 全滅 | 平均ターン | ひるみ | 気絶 | キレ |');
console.log('|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const lv of [1, 5, 10]) for (const weakness of [null, '会心']) {
  const hp = raidFullHp(ev, lv);
  const rng = makeRng(2027);
  const DOG = 'matsumura-ssr-dog';
  const ids = regularIds();
  function pickTeam(withDog) {
    const t = withDog ? [DOG] : [], fr = new Set(withDog ? [CHARACTERS[DOG].friend] : []);
    while (t.length < 3) { const id = ids[Math.floor(rng() * ids.length)]; if (fr.has(CHARACTERS[id].friend)) continue; fr.add(CHARACTERS[id].friend); t.push(id); }
    return t;
  }
  function attempt(team) {
    const foes = raidFoes(ev, lv, hp, rng);
    let s = createBattle(team, foes, { ...raidOptions(ev, lv, ev.devStart), weakness });
    const counts = { flinch: 0, stun: 0, anger: 0 };
    while (!s.winner) {
      const result = resolveTurn(s, { ...cpuCommands(s, 'A', rng, { smart: 1 }), ...cpuCommands(s, 'B', rng, { smart: 1 }) }, rng);
      s = result.state;
      for (const e of result.events) if (Object.hasOwn(counts, e.type)) counts[e.type]++;
    }
    const boss = s.units.find(u => u.charId === ev.boss);
    return { ...counts, damage: boss.lost ?? 0, exposed: !!boss.exposed, wiped: s.units.filter(u => u.side === 'A').every(u => !u.alive), turns: s.turn - 1 };
  }
  for (const [label, level, awaken] of [['弱め(Lv15・覚醒0)', 15, 0], ['中くらい(Lv30・覚醒1)', 30, 1], ['強い(Lv50・覚醒3)', 50, 3]]) {
    for (const withDog of [false, true]) {
      const rs = [];
      for (let p = 0; p < N; p++) {
        const team = pickTeam(withDog).map(id => ({ charId: id, stats: statsOf(id, autoOwn(id, level, awaken)) }));
        rs.push(attempt(team));
      }
      const avg = Math.round(rs.reduce((a, r) => a + r.damage, 0) / N), max = Math.max(...rs.map(r => r.damage));
      const pct = k => Math.round(100 * rs.filter(k).length / N);
      const mean = key => (rs.reduce((sum, r) => sum + r[key], 0) / N).toFixed(2);
      console.log(`| ${lv} | ${weakness ?? "なし"} | ${label} | ${withDog ? 'あり' : 'なし'} | ${avg} | ${(100 * avg / hp).toFixed(1)}% | ${max} | ${pct(r => r.exposed)}% | ${pct(r => r.wiped)}% | ${(rs.reduce((a, r) => a + r.turns, 0) / N).toFixed(1)} | ${mean('flinch')} | ${mean('stun')} | ${mean('anger')} |`);
    }
  }
}
