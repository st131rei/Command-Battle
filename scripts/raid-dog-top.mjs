// node scripts/raid-dog-top.mjs [探索を省く場合はキャラIDをカンマ区切りで3つ指定]
import { MAX_AWAKEN } from '../src/game/awaken.js';
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS, regularIds } = await import(R + 'data/characters.js');
const { createBattle } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');
const { autoOwn } = await import(R + 'game/cpu.js');
const { statsOf } = await import(R + 'game/growth.js');
const { EVENTS } = await import(R + 'data/events.js');
const { raidFoes, raidOptions, raidFullHp, raidBoss } = await import(R + 'game/raid.js');
const ev = EVENTS.find(e => e.id === 'dog1');
const ids = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
const unit = (charId, lv = 50, aw = MAX_AWAKEN) => ({ charId, stats: statsOf(charId, autoOwn(charId, lv, aw)) });
function fight(team, rng, lv = 1, left = raidFullHp(ev, lv), weakness = null) {
  let s = createBattle(team, raidFoes(ev, lv, left, rng), { ...raidOptions(ev, lv, ev.devStart), weakness });
  while (!s.winner) {
    s = resolveTurn(s, { ...cpuCommands(s, 'A', rng, { smart: 1 }), ...cpuCommands(s, 'B', rng, { smart: 1 }) }, rng).state;
  }
  const b = s.units.find(u => u.charId === ev.boss);
  return { damage: Math.max(b.lost ?? 0, b.alive ? 0 : left), wiped: !s.units.some(u => u.side === 'A' && u.alive) };
}
function search() {
  let teams = [];
  for (const [i, a] of ids.entries()) for (let j = i + 1; j < ids.length; j++) for (const c of ids.slice(j + 1)) {
    const group = [a, ids[j], c];
    if (new Set(group.map(id => CHARACTERS[id].friend)).size === 3) teams.push({ group });
  }
  for (const [n, keep] of [[6, 100], [60, 15], [600, 5]]) {
    for (const t of teams) {
      const team = t.group.map(id => unit(id)), rng = makeRng(1024 + n);
      let sum = 0;
      for (let i = 0; i < n; i++) sum += fight(team, rng).damage;
      t.avg = sum / n;
    }
    console.log(teams.length, n);
    teams = teams.sort((a, b) => b.avg - a.avg).slice(0, keep);
    console.log(teams.slice(0, 5));
  }
  return teams[0].group;
}
const top = (process.argv[2]?.split(',') ?? search()).map(id => unit(id));
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
function middle(rng) {
  const pool = regularIds().filter(id => CHARACTERS[id].friend !== CHARACTERS['matsumura-ssr-dog'].friend);
  const team = new Map();
  while (team.size < 3) {
    const id = pool[Math.floor(rng() * pool.length)];
    team.set(CHARACTERS[id].friend, unit(id, 30, 1));
  }
  return [...team.values()];
}
console.log('Lv 編成 平均ダメージ HP比% 最大 全滅率%');
for (const lv of [1, 5, 10]) for (const mid of [false, true]) {
  const rng = makeRng(2027);
  const rs = Array.from({ length: 500 }, () => fight(mid ? middle(rng) : top, rng, lv));
  const ds = rs.map(r => r.damage), avg = mean(ds);
  console.log(lv, mid ? 'mid' : 'top', avg, avg * 100 / raidFullHp(ev, lv), Math.max(...ds), rs.filter(r => r.wiped).length / 5);
}
function clear(seed, weakness) {
  const rng = makeRng(seed);
  let total = 0;
  for (let count = 0; ; count++) {
    const { lv, left } = raidBoss(ev, total);
    if (lv > 10) return count;
    total += fight(top, rng, lv, left, weakness).damage;
  }
}
for (const weakness of [null, ...ev.raid.weaknesses]) {
  const counts = Array.from({ length: 10 }, (_, i) => clear(8500 + i, weakness));
  console.log(weakness, mean(counts), counts.join(','));
}
