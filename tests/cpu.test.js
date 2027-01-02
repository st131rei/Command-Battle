import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CPU_LEVELS, CPU_MAX, cpuLevel, buildCpuTeam, autoOwn, bandPool, HARD_BAND } from '../src/game/cpu.js';
import { powerOfStats, powerOf } from '../src/game/power.js';
import { CHARACTERS } from '../src/data/characters.js';
import { pointsLeft } from '../src/game/growth.js';
import { makeRng } from '../src/battle/rng.js';
import { cpuCommands } from '../src/battle/ai.js';
import { getUnit, skillsOf } from '../src/battle/state.js';
import { battle } from './helpers.js';
import { cpuUnderMult, cpuStoneMult } from '../src/game/cpu.js';
import { applyOutcome } from '../src/game/outcome.js';
import { newSave } from '../src/game/save.js';
import { META_TEAMS } from '../src/data/meta-teams.js';
import { createBattle } from '../src/battle/state.js';

test('非番の自衛官は索敵4個の敵を狙撃', () => {
  const team = ['kinpara-ssr-bd', 'ogata-ssr', 'sugai-ssr'].map(charId => ({ charId, stats: CHARACTERS[charId].base }));
  const state = createBattle(team, team);
  state.units[4].spots = Array.from({ length: 4 }, () => ({ turns: 3 }));
  const cmd = cpuCommands(state, 'A', () => 0.5, { smart: 1 }).A0;
  assert.deepEqual(cmd, { skill: 2, target: 'B1' });
});

test('CPU の強さは Lv1〜10。Lv が上がるほど、賢さ・組み合わせの順位・戦闘力のどれも下がらない', () => {
  assert.equal(CPU_LEVELS.length, CPU_MAX);
  assert.equal(CPU_MAX, 10);
  for (let i = 1; i < CPU_MAX; i++) {
    assert.ok(CPU_LEVELS[i].smart >= CPU_LEVELS[i - 1].smart);
    assert.ok(CPU_LEVELS[i].power > CPU_LEVELS[i - 1].power, `power Lv${i + 1}`);
    assert.ok(CPU_LEVELS[i].band[0] <= CPU_LEVELS[i - 1].band[0] && CPU_LEVELS[i].band[1] <= CPU_LEVELS[i - 1].band[1], `band Lv${i + 1}`);
  }
  assert.equal(cpuLevel(0), CPU_LEVELS[0]);
  assert.equal(cpuLevel(99), CPU_LEVELS[9]);
});

test('自動の育て方: 振れる数を超えない・上限を超えない・Lv が高いほど強い', () => {
  for (const id of ['kazuma-ssr', 'sugai-sr']) {
    const lo = autoOwn(id, 10), hi = autoOwn(id, 50);
    assert.ok(pointsLeft(lo) >= 0 && pointsLeft(hi) >= 0);
    assert.ok(powerOf(id, hi) > powerOf(id, lo));
  }
});

test('相手のチーム: 3人・同じ友人なし・合計の戦闘力がねらいに近い', () => {
  const rng = makeRng(3);
  for (const target of [3000, 3600, 4200]) {
    const t = buildCpuTeam(target, rng);
    assert.equal(t.length, 3);
    assert.equal(new Set(t.map(f => CHARACTERS[f.charId].friend)).size, 3);
    const sum = t.reduce((a, f) => a + powerOfStats(f.charId, f.stats), 0);
    assert.ok(Math.abs(sum - target) < 60, `${target} → ${sum}`);
  }
});

test('賢い CPU: 必殺技が撃てれば撃ち、単体攻撃は一番 HP の少ない相手を狙う', () => {
  const s = battle();
  getUnit(s, 'A1').hp = 5;
  const b0 = getUnit(s, 'B0'); b0.gauge = b0.gaugeMax;
  const c = cpuCommands(s, 'B', makeRng(1), { smart: 1 });
  assert.equal(c.B0.skill, 3);
  for (const id of ['B1', 'B2']) {
    const sk = skillsOf(getUnit(s, id))[c[id].skill];
    if (sk.target === 'enemy') assert.equal(c[id].target, 'A1');
  }
});

test('CPU戦の石: Lv1 ×0.5・Lv4 ×1・Lv10 ×2。生き残り3人なら Lv10 で 200', () => {
  assert.equal(cpuStoneMult(1), 0.5);
  assert.equal(cpuStoneMult(4), 1);
  assert.equal(cpuStoneMult(10), 2);
  for (let n = 2; n <= 10; n++) assert.ok(cpuStoneMult(n) > cpuStoneMult(n - 1));
  const s = { ...newSave(), stones: 0 };
  assert.equal(applyOutcome(s, { ids: [], winner: 'A', mySide: 'A', alive: 3, stoneMult: cpuStoneMult(10) }).stones, 200);
  assert.equal(applyOutcome(s, { ids: [], winner: 'A', mySide: 'A', alive: 1, stoneMult: cpuStoneMult(1) }).stones, 15);
});

test('格下補正は85%以上で等倍、60%以下で下限、その間は直線', () => {
  const power = cpuLevel(10).power;
  assert.equal(cpuUnderMult(10, 5000), 1);
  assert.equal(cpuUnderMult(10, 6000), 1);
  assert.equal(cpuUnderMult(10, power / 0.725), 0.6);
  assert.equal(cpuUnderMult(10, 7000), 0.61);
  assert.equal(cpuUnderMult(10, 8500), 0.2);
  assert.equal(cpuUnderMult(10, 9000), 0.2);
  for (const p of [0, -1, NaN, Infinity, '9000']) assert.equal(cpuUnderMult(10, p), 1);
});

test('強い組み合わせ: 全組み合わせ・同じ友人なし・edge の大きい順。高い Lv の CPU はその上位から選ぶ', () => {
  const ids = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
  const expected = new Set();
  for (const [i, a] of ids.entries()) {
    for (let j = i + 1; j < ids.length; j++) {
      for (const c of ids.slice(j + 1)) {
        const team = [a, ids[j], c];
        if (new Set(team.map(id => CHARACTERS[id].friend)).size === 3) expected.add(team.sort().join());
      }
    }
  }
  assert.equal(META_TEAMS.length, expected.size);
  assert.deepEqual(new Set(META_TEAMS.map(({ team }) => [...team].sort().join())), expected);
  for (let i = 1; i < META_TEAMS.length; i++) assert.ok(META_TEAMS[i].edge <= META_TEAMS[i - 1].edge);
  const rng = makeRng(9);
  for (const lv of [CPU_LEVELS[0], CPU_LEVELS[5], CPU_LEVELS[9], { band: HARD_BAND }]) {
    const allowed = new Set(bandPool(lv.band).map(t => t.join()));
    for (const want of [2400, 3600, 6000]) {   // 合わせられない戦闘力でも、範囲の外の組は選ばない
      const t = buildCpuTeam(want, rng, lv);
      assert.ok(allowed.has(t.map(f => f.charId).join()), t.map(f => f.charId).join());
    }
  }
  assert.equal(bandPool(CPU_LEVELS[9].band).length, Math.ceil(0.02 * META_TEAMS.length));
});

test('見直し: 裏モードの範囲は、その Lv の範囲より弱くならない', async () => {
  const { hardBand, cpuLevel, CPU_MAX } = await import('../src/game/cpu.js');
  for (let lv = 1; lv <= CPU_MAX; lv++) {
    const b = cpuLevel(lv).band, h = hardBand(b);
    assert.ok(h[0] <= b[0] && h[1] <= b[1], `Lv${lv}`);
  }
  assert.deepEqual(hardBand(cpuLevel(10).band), [0, 0.02]);
});

test('CPUも時間指定便のターンを選ぶ', () => {
  const s = battle([{ charId: 'ogata-ssr-post' }]);
  s.units[0].mp = 50;
  const cmd = cpuCommands(s, 'A', () => 0.5).A0;
  assert.equal(cmd.skill, 1);
  assert.ok([1, 2, 3].includes(cmd.delay));
});

test('CPUはアレンを狙い、序盤にまてを使うが4回目は選ばない', () => {
  const charId = 'matsumura-ssr-dog';
  const f = { charId, stats: CHARACTERS[charId].base };
  const s = createBattle([f], [f]);
  const choose = () => cpuCommands(s, 'A', () => 0.1, { smart: 1 }).A0;
  s.units[1].mp = 0;
  assert.equal(choose().skill, 1);
  s.units[0].stay = 3;
  assert.equal(choose().target, 'B0:dog');
  s.units[1].mp = 30;
  assert.equal(choose().skill, 2);
});

test('avoid: 自分とまったく同じ3人の組は相手に出ない', () => {
  const band = [0, 0.02], pool = bandPool(band), mine = pool[0];
  const rng = makeRng(7);
  for (let i = 0; i < 300; i++) {
    const ids = buildCpuTeam(4000, rng, { band, avoid: mine }).map(f => f.charId);
    assert.ok(!(ids.length === 3 && mine.every(id => ids.includes(id))), ids.join(','));
  }
  const free = makeRng(1);
  for (let i = 0; i < 100; i++) {
    const ids = buildCpuTeam(3000, free, { avoid: ['nakata-ssr', 'ogata-ssr', 'yamaguchi-ssr'] }).map(f => f.charId).sort();
    assert.notDeepEqual(ids, ['nakata-ssr', 'ogata-ssr', 'yamaguchi-ssr']);
  }
});

test('監督の条件と残り回数。通常コマンドと乱数消費は変えない', () => {
  const s = battle();
  const u = getUnit(s, 'B0');
  u.gauge = u.gaugeMax;
  const run = () => cpuCommands(s, 'B', makeRng(5));
  s.managers = { B: { id: 'kamata', left: 2 } };
  assert.equal(run().MB, undefined);
  s.turn = 2;
  u.gauge = 0;
  assert.equal(run().MB, undefined);
  u.gauge = u.gaugeMax;
  const a = makeRng(5), b = makeRng(5);
  const { MB, ...rest } = cpuCommands(s, 'B', a, { smart: 1 });
  assert.deepEqual(MB, {});
  assert.deepEqual(rest, cpuCommands({ ...s, managers: undefined }, 'B', b, { smart: 1 }));
  assert.equal(a(), b());
  s.managers.B.left = 0;
  assert.equal(run().MB, undefined);
  s.managers = { A: { id: 'fukase', left: 1 } };
  s.turn = 1;
  for (const ally of s.units.filter(x => x.side === 'A')) ally.hp = ally.stats.hp / 2;
  assert.equal(cpuCommands(s, 'A', a).MA, undefined);
  getUnit(s, 'A0').hp--;
  assert.deepEqual(cpuCommands(s, 'A', a).MA, {});
});
