// node scripts/stat-value.mjs [各条件の試合数]
import { CHARACTERS } from '../src/data/characters.js';
import { BALANCE } from '../src/data/balance.js';
import { EVENTS } from '../src/data/events.js';
import { bossFighter } from '../src/game/event.js';
import { autoOwn } from '../src/game/cpu.js';
import { GROWTH, STAT_KEYS, capOf, expAt, statsOf } from '../src/game/growth.js';
import { makeRng } from '../src/battle/rng.js';
import { createBattle } from '../src/battle/state.js';
import { cpuCommands } from '../src/battle/ai.js';
import { resolveTurn } from '../src/battle/turn.js';

const n = Number(process.argv[2] ?? 1000);
if (!Number.isSafeInteger(n) || n < 1) throw Error('試合数は正の整数');
const types = ['atk', 'def', 'foc', 'hp', 'auto'];
const ids = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
const rng = makeRng(2026);
function pickTeam() {
  const team = new Map();
  while (team.size < 3) {
    const id = ids[Math.floor(rng() * ids.length)];
    team.set(CHARACTERS[id].friend, id);
  }
  return [...team.values()];
}
const teams = Array.from({ length: Math.ceil(n / 2) }, pickTeam);

// 上限後は次の型へ進み、HPの次はおまかせの重みで配る
function build(id, type) {
  if (type === 'auto') return autoOwn(id, 30);
  const points = Object.fromEntries(STAT_KEYS.map(k => [k, 0]));
  const room = k => CHARACTERS[id].base[k] + (points[k] + 1) * GROWTH.perPoint[k] <= capOf(id, k);
  let left = 29 * GROWTH.pointsPerLevel;
  const order = ['hp','hp','hp','atk','atk','atk','atk','def','def','spd','foc','foc'];
  for (const k of types.slice(types.indexOf(type), -1)) {
    while (left && room(k)) { points[k]++; left--; }
  }
  while (left && order.some(room)) {
    for (const k of order) if (left && room(k)) { points[k]++; left--; }
  }
  return { points, exp: expAt(30), awaken: 0 };
}
const fighter = (charId, own) => ({ charId, stats: statsOf(charId, own) });
function play(a, b, random, raid = false) {
  let s = createBattle(a, b, raid ? { raid, lastTurn: EVENTS[0].maxTurns } : {});
  let turns = 0;
  while (!s.winner) {
    const commands = side => cpuCommands(s, side, random, raid ? { smart: 1 } : undefined);
    s = resolveTurn(s, { ...commands('A'), ...commands('B') }, random).state;
    turns++;
  }
  return { s, turns };
}

let total = 0, sudden = 0;
function rate(a, b, countTurns = false) {
  let wins = 0;
  for (let i = 0; i < n; i++) {
    const team = teams[Math.floor(i / 2)];
    const flip = i % 2;
    const { s, turns } = play(team.map(flip ? b : a), team.map(flip ? a : b), makeRng(10001 + i));
    if (countTurns) {
      total += turns;
      if (turns >= BALANCE.suddenStart) sudden++;
    }
    wins += s.winner === (flip ? 'B' : 'A') ? 1 : s.winner === (flip ? 'A' : 'B') ? 0 : 0.5;
  }
  return wins / n;
}
const pct = p => (100 * p).toFixed(2);
const { defK, damageScale, critPerFocus, critMultiplier } = BALANCE;
console.log({ n, defK, damageScale, critPerFocus, critMultiplier, critMax: BALANCE.critMax, perPoint: GROWTH.perPoint });
console.log('20pt win% rating/point/team atkRatio');
let atk;
for (const k of ['atk', ...STAT_KEYS.filter(k => k !== 'atk')]) {
  const p = rate(id => fighter(id, { exp: expAt(30), points: { [k]: 20 } }), id => fighter(id, autoOwn(id, 1)));
  const value = 400 * Math.log10(p / (1 - p)) / 20;
  if (k === 'atk') atk = value;
  console.log(k, pct(p), value.toFixed(3), (value / atk).toFixed(3));
}

const rows = types.map(() => []);
const side = type => id => fighter(id, build(id, type));
for (let i = 0; i < types.length; i++) {
  rows[i][i] = '-';
  for (let j = i + 1; j < types.length; j++) {
    const p = rate(side(types[i]), side(types[j]), true);
    rows[i][j] = pct(p);
    rows[j][i] = pct(1 - p);
  }
}
console.log('Lv30 win%', ...types);
rows.forEach((row, i) => console.log(types[i], ...row));
console.log('Lv30 turns', (total / (10 * n)).toFixed(3), 'sudden%', pct(sudden / (10 * n)));

// ボスの残りHPを次の挑戦に引き継ぐ
const boss = bossFighter(EVENTS[0], 1);
let raidTurns = 0;
for (const [i, ids] of teams.entries()) {
  const team = ids.map(id => fighter(id, autoOwn(id, 30, 1)));
  const random = makeRng(30001 + i);
  let hp = boss.stats.hp;
  for (let attempt = 0; hp > 0; attempt++) {
    if (attempt >= 40) throw Error('未討伐');
    const { s, turns } = play(team, [{ ...boss, hp }], random, true);
    raidTurns += turns;
    hp = s.units.find(u => u.side === 'B').hp;
  }
}
console.log('raid', boss.charId, 'Lv1 vs Lv30+1', teams.length, 'turns', (raidTurns / teams.length).toFixed(3));

