import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../src/battle/state.js';
import { resolveTurn } from '../src/battle/turn.js';
import { makeRng, pick } from '../src/battle/rng.js';
import { CHARACTERS } from '../src/data/characters.js';

const IDS = Object.keys(CHARACTERS);
const UNIT_IDS = ['A0', 'A1', 'A2', 'B0', 'B1', 'B2', 'Z9', null];

function team(rng) {
  return [0, 1, 2].map(() => { const id = pick(rng, IDS); return { charId: id, stats: { ...CHARACTERS[id].base } }; });
}

// 正しいもの・不正なもの(範囲外の技、存在しない対象、未指定)を混ぜる
function randomCommands(rng) {
  const c = {};
  for (const id of ['A0', 'A1', 'A2', 'B0', 'B1', 'B2']) {
    const r = rng();
    if (r < 0.1) continue;
    c[id] = { skill: r < 0.15 ? 9 : Math.floor(rng() * 4), target: pick(rng, UNIT_IDS) };
  }
  return c;
}

function play(seed, check) {
  const rng = makeRng(seed);
  let state = createBattle(team(rng), team(rng));
  for (let i = 0; i < 200 && !state.winner; i++) {
    const before = state;
    const r = resolveTurn(state, randomCommands(rng), rng);
    check?.(before, r);
    state = r.state;
  }
  return state;
}

test('どのシードでも200ターン以内に決着し、例外を出さない', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const s = play(seed);
    assert.ok(['A', 'B', 'draw'].includes(s.winner), `seed ${seed}: winner ${s.winner}`);
  }
});

test('毎ターン: hp・mp・gauge が範囲内、alive は hp > 0 と一致', () => {
  for (let seed = 1; seed <= 200; seed++) {
    play(seed, (_, { state }) => {
      for (const u of state.units) {
        assert.ok(u.hp >= 0 && u.hp <= u.stats.hp, `seed ${seed} ${u.id} hp ${u.hp}`);
        assert.ok(u.mp >= 0, `seed ${seed} ${u.id} mp ${u.mp}`);
        assert.ok(u.gauge >= 0 && u.gauge <= u.gaugeMax, `seed ${seed} ${u.id} gauge ${u.gauge}`);
        assert.equal(u.alive, u.hp > 0, `seed ${seed} ${u.id}`);
      }
    });
  }
});

test('倒れたユニットは action を出さない・damage を受けない', () => {
  for (let seed = 1; seed <= 200; seed++) {
    play(seed, (before, { events }) => {
      const down = new Set(before.units.filter(u => !u.alive).map(u => u.id));
      let delivery;
      for (const e of events) {
        if (e.type === 'action') assert.ok(!down.has(e.actor), `seed ${seed}: ${e.actor} acted while down`);
        if (e.type === 'damage') {
          assert.ok(!down.has(e.target), `seed ${seed}: ${e.target} hit while down`);
          // 再配達は倒れた直後にも届く。直前の配達と送り主・宛先が一致する場合だけ許す。
          const delivered = delivery?.actor === e.actor && delivery?.target === e.target;
          assert.ok(!down.has(e.actor) || delivered, `seed ${seed}: ${e.actor} dealt damage while down`);
        }
        delivery = e.type === 'deliver' ? e : null;
        if (e.type === 'faint') down.add(e.unit);
        if (e.type === 'revive') down.delete(e.unit);
      }
    });
  }
});

test('JSON 往復した state から続けても、同じシードなら同じ結果', () => {
  for (let seed = 1; seed <= 50; seed++) {
    play(seed, (before, r) => {
      if (before.turn % 3) return;
      const cmds = randomCommands(makeRng(seed * 7));
      const a = resolveTurn(before, cmds, makeRng(seed));
      const b = resolveTurn(JSON.parse(JSON.stringify(before)), cmds, makeRng(seed));
      assert.deepEqual(b, a);
    });
  }
});

test('入力の state は書き換えられない', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const rng = makeRng(seed);
    let state = createBattle(team(rng), team(rng));
    for (let i = 0; i < 200 && !state.winner; i++) {
      const snap = JSON.stringify(state);
      const r = resolveTurn(state, randomCommands(rng), rng);
      assert.equal(JSON.stringify(state), snap);
      state = r.state;
    }
  }
});

test('end イベントは決着ターンに1回だけで、state.winner と一致', () => {
  for (let seed = 1; seed <= 200; seed++) {
    let ends = 0;
    const s = play(seed, (_, { state, events }) => {
      const e = events.filter(x => x.type === 'end');
      ends += e.length;
      if (state.winner) assert.deepEqual(e, [{ type: 'end', winner: state.winner }]);
      else assert.equal(e.length, 0);
    });
    assert.equal(ends, 1, `seed ${seed}`);
  }
});
