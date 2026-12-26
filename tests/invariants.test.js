import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS, playableIds } from '../src/data/characters.js';
import { createBattle, getUnit, skillsOf, nativeSkills, canUseSkill, BASIC } from '../src/battle/state.js';
import { cpuCommands } from '../src/battle/ai.js';
import { makeRng, pick } from '../src/battle/rng.js';
import { resolveTurn } from '../src/battle/turn.js';

const ids = playableIds();
const slots = ['A0', 'A1', 'A2', 'B0', 'B1', 'B2'];

function team(rng, first, offset) {
  const chosen = [first];
  while (chosen.length < 3) {
    const id = pick(rng, ids);
    if (chosen.every(x => CHARACTERS[x].friend !== CHARACTERS[id].friend)) chosen.push(id);
  }
  return chosen.map((charId, i) => {
    const stats = { ...CHARACTERS[charId].base };
    // 整数の基礎値に別々の端数を足し、同速時の配列順による決着を避ける。
    if (offset != null) stats.spd += (offset + i + 1) / 997;
    return { charId, stats };
  });
}

function mixed(state, rng, smart) {
  const cmds = {};
  for (const side of ['A', 'B']) Object.assign(cmds, cpuCommands(state, side, rng, { smart: smart[side] }));
  for (const [id, c] of Object.entries(cmds)) {
    const r = rng();
    if (r < .15) c.anchor = true;
    else if (r < .35) c.second = { skill: Math.floor(rng() * 4), target: pick(rng, slots) };
    else if (r < .38) cmds[id] = { skill: 7, target: 'Z9' };
    else if (r < .40) delete cmds[id];
  }
  return cmds;
}

function explicit(state, rng) {
  const cmds = {};
  for (const u of state.units.filter(x => x.alive)) {
    const skill = pick(rng, [0, 1, 2, 3].filter(i => canUseSkill(u, i, state)));
    const kind = skillsOf(u)[skill].target;
    const pool = state.units.filter(t => (t.side === u.side) === kind.startsWith('ally')
      && t.alive === (kind !== 'allyDown'));
    // 祝い済みな音は倒れた味方がいなくても撃てる(代わりの効果)。そのときは対象なし
    cmds[u.id] = { skill, target: kind === 'self' ? u.id : pool.length ? pick(rng, pool).id : null };
  }
  return cmds;
}

const flip = x => typeof x === 'string' ? x.replace(/^([AB])(?=\d(:dog)?$|$)/, s => s === 'A' ? 'B' : 'A') : x;
function mirror(x) {
  if (Array.isArray(x)) return x.map(mirror);
  if (!x || typeof x !== 'object') return flip(x);
  const out = Object.fromEntries(Object.entries(x).map(([k, v]) => [flip(k), mirror(v)]));
  if (x.type === 'judge') [out.a, out.b] = [x.b, x.a];
  return out;
}

function battles(check, symmetric = false) {
  const seen = new Set();
  const failures = [];
  for (let seed = 1; seed <= Math.max(300, ids.length); seed++) {
    const rng = makeRng(seed);
    const a = team(rng, ids[(seed - 1) % ids.length], symmetric ? 0 : null);
    const b = team(rng, pick(rng, ids), symmetric ? 3 : null);
    let state = createBattle(a, b);
    let other = symmetric && createBattle(b, a);
    for (const u of state.units) seen.add(u.charId);
    const smart = { A: pick(rng, [0, .5, 1]), B: pick(rng, [0, .5, 1]) };
    while (!state.winner && state.turn <= 60) {
      const cmds = symmetric ? explicit(state, rng) : mixed(state, rng, smart);
      const result = resolveTurn(state, cmds, symmetric ? () => .5 : rng);
      const swapped = symmetric && resolveTurn(other, mirror(cmds), () => .5);
      let failed = false;
      const verify = (ok, event, detail) => {
        if (!ok && !failed) {
          failures.push({ seed, turn: state.turn, event, detail });
          failed = true;
        }
      };
      check({ before: state, ...result, swapped, verify });
      if (failed) break; // 差が出た試合の後続ターンは比較不能。別 seed は最後まで調べる。
      state = result.state;
      other = swapped.state;
    }
  }
  assert.deepEqual(seen, new Set(ids));
  if (failures.length) assert.fail(failures.map(f => JSON.stringify(f)).join('\n'));
}

test('左右を入れ替えても行動と勝敗が一致する', () => battles(({ events, state, swapped, verify }) => {
  // 行動の部分(最後の action まで)は、入れ替えた側のイベントとそのまま一致する。
  // ターン始めの乗り換え上手とターン終わりの処理は全員まとめて units の順(A→B)に出るので、並びは比べず、ターン後の状態で比べる。
  const actionPart = log => log.slice(0, log.findLastIndex(e => e.type === 'action') + 1).filter(e => e.trait !== 'transfer');
  const a = actionPart(mirror(events)), b = actionPart(swapped.events);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    verify(JSON.stringify(a[i]) === JSON.stringify(b[i]), a[i] ?? b[i], { mirrored: b[i], previous: b[i - 1] });
  }
  const view = u => mirror({ hp: u.hp, mp: u.mp, alive: u.alive, gauge: u.gauge, stats: u.stats, mods: u.mods, dots: u.dots,
    healBlock: u.healBlock, spots: u.spots ?? [], marks: u.marks ?? [], ban: u.ban ?? null, dog: u.dog ?? null, rage: !!u.rage, stay: u.stay ?? 0 });
  for (const u of state.units) {
    const v = getUnit(swapped.state, flip(u.id));
    // view(u) は u の中身の id を入れ替えたもの。相手側 v の生の中身(view を戻したもの)と一致するはず
    verify(JSON.stringify(mirror(view(v))) === JSON.stringify(view(u)), events.findLast(e => (e.unit ?? e.target) === u.id), { unit: u.id, want: view(u), got: mirror(view(v)) });
  }
  verify(flip(state.winner) === swapped.state.winner, events.at(-1), swapped.state.winner);
}, true));

test('戦闘不能中の本人とアレンは攻撃しない', () => battles(({ before, events, verify }) => {
  const dead = new Set(before.units.filter(u => !u.alive).map(u => u.id));
  const dogs = new Set(before.units.filter(u => u.dog && !u.dog.alive).map(u => u.id));
  let action, prev;
  for (const e of events) {
    if (e.type === 'faint') dead.add(e.unit);
    if (e.type === 'revive' || (e.type === 'trait' && e.hp > 0)) dead.delete(e.unit);
    if (e.type === 'dogFaint') dogs.add(e.owner);
    if (e.type === 'chase') verify(!dogs.has(e.owner) && !dead.has(e.owner), e);
    if (dead.has(e.actor)) {
      // 再配達は発送済みの荷物の着弾。発送者が倒れた瞬間にも発生する。
      const delivery = e.type === 'deliver' || (e.type === 'damage' && prev?.type === 'deliver'
        && prev.actor === e.actor && prev.target === e.target);
      verify(delivery && getUnit(before, e.actor).trait === 'redeliver', e, prev);
    }
    if (e.type === 'action') action = e;
    if (dogs.has(e.actor) && ['damage', 'dogDamage'].includes(e.type)) {
      const skill = CHARACTERS[getUnit(before, e.actor).charId].skills[action?.skillIndex];
      const dogHit = action?.actor === e.actor && skill?.dogHit && action.name === skill.name;
      verify(!dogHit && !(prev?.type === 'chase' && prev.owner === e.actor), e, action);
    }
    prev = e;
  }
}));

test('行動名はターン開始時の技か説明できる切り替えに限る', () => battles(({ before, events, verify }) => {
  const units = structuredClone(before.units);
  const banned = new Set();
  for (const e of events) {
    const u = units.find(x => x.id === (e.actor ?? e.unit));
    if (e.type === 'ban') u.ban = { skill: e.skill };
    if (e.type === 'banned') banned.add(e.unit);
    if (e.type === 'revive') delete u.ban;
    if (e.type === 'rage') u.rage = true;
    if (e.type === 'stay') u.fetch = 1;
    if (e.type === 'action') {
      const start = getUnit(before, e.actor);
      const i = e.skillIndex;
      const initial = skillsOf(start)[i]?.name;
      const switched = nativeSkills(u)[i]?.name;
      const basic = i === 0 && e.name === BASIC.name && (banned.has(e.actor) || skillsOf(u)[0].name === BASIC.name);
      verify(!!initial && (e.name === initial || basic ||
        (e.name === switched && (u.rage !== start.rage || (i === 1 && u.fetch > 0)))), e, { initial, switched, mp: u.mp });
      banned.delete(e.actor);
    }
    if (u && e.mp != null) u.mp = e.mp;
  }
}));

test('蘇生後に残る効果は蘇生後に付与されたものだけ', () => battles(({ events, state, verify }) => {
  for (const u of state.units) {
    const i = events.findLastIndex(e => e.type === 'revive' && e.unit === u.id);
    if (i < 0) continue;
    const fresh = { spots: [], marks: [], ban: [], dots: [], mods: [] };
    for (const e of events.slice(i + 1)) {
      if (e.target === u.id && e.type === 'refuse') {
        fresh.mods.push(...e.moved.mods);
        fresh.dots.push(...e.moved.dots);
      }
      if (e.unit !== u.id) continue;
      if (e.type === 'spot') fresh.spots = Array(e.count).fill(e);
      if (e.type === 'mark') fresh.marks.push(e);
      if (e.type === 'ban') fresh.ban = [e];
      if (e.type === 'status' && e.dots) fresh.dots.push({ kind: e.status });
      if (e.type === 'mod') fresh.mods.push(e);
    }
    for (const [key, list] of Object.entries(fresh)) {
      const remaining = key === 'ban' ? [u.ban].filter(Boolean) : u[key] ?? [];
      for (const item of remaining) {
        const j = list.findIndex(x => ['owner', 'skill', 'kind', 'stat', 'mult'].every(k => x[k] === item[k]));
        verify(j >= 0, events[i], { key, item });
        list.splice(j, 1);
      }
    }
  }
}));

test('HP・MP・ゲージとダメージ量の範囲', () => battles(({ state, events, verify }) => {
  for (const e of events) if (e.type === 'damage') verify(Number.isInteger(e.amount) && e.amount >= 1, e);
  for (const u of state.units) {
    const range = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
    if (!range(u.hp, u.stats.hp) || !range(u.mp, u.stats.mp) || !range(u.gauge, u.gaugeMax)
      || (!u.alive && u.hp !== 0) || (u.dog && !range(u.dog.hp, u.dog.max))) {
      verify(false, events.findLast(e => [e.unit, e.actor, e.target, e.owner].includes(u.id)) ?? events.at(-1), u);
    }
  }
}));
