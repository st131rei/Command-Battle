import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuWord, practiceLevel, practiceStoneMult, unlocksHard } from '../src/game/practice.js';
import { cpuLevel, cpuStoneMult, hardBand, CPU_MAX } from '../src/game/cpu.js';
import { HARD_STONE_MULT } from '../src/game/hard.js';
import { settleBattle, applyOutcome, outcomeText } from '../src/game/outcome.js';
import { recordBattle, rankText, resultOf } from '../src/game/profile.js';
import { newSave } from '../src/game/save.js';

// 2026-12-16 main.js から出した CPU戦の決まりごと(出す前と同じ値になることを確かめる)
test('cpuWord: Lv ごとの言葉', () => {
  assert.deepEqual(Array.from({ length: CPU_MAX }, (_, i) => cpuWord(i + 1)),
    ['やさしい', 'やさしい', 'ふつう', 'ふつう', 'すこし強い', '手ごわい', '手ごわい', 'かなり手ごわい', 'かなり手ごわい', '最強']);
});
test('practiceLevel: 通常は cpuLevel、裏モードは必ず賢く強い組み合わせから', () => {
  for (let lv = 1; lv <= CPU_MAX; lv++) {
    assert.deepEqual(practiceLevel(lv, false), cpuLevel(lv));
    assert.deepEqual(practiceLevel(lv, true), { ...cpuLevel(lv), smart: 1, band: hardBand(cpuLevel(lv).band) });
  }
});
test('practiceStoneMult: 格下補正と裏モードの倍率を両方掛ける', () => {
  assert.equal(practiceStoneMult(10, false, 8500), 2 * 0.2);
  assert.equal(practiceStoneMult(10, true, 8500), 2 * 0.2 * HARD_STONE_MULT);
  // 100 × 0.5 × 0.29 は浮動小数で 14.4999… になる。精算で丸めて 3人生存の勝ちが 15 になること
  assert.equal(applyOutcome(newSave(), { ids: [], winner: 'A', mySide: 'A', alive: 3, stoneMult: practiceStoneMult(1, false, 4140) }).stones, 15);
});

test('practiceStoneMult: 裏モードは HARD_STONE_MULT 倍', () => {
  for (let lv = 1; lv <= CPU_MAX; lv++) {
    assert.equal(practiceStoneMult(lv, false), cpuStoneMult(lv));
    assert.equal(practiceStoneMult(lv, true), cpuStoneMult(lv) * HARD_STONE_MULT);
  }
});
test('unlocksHard: A が Lv7 以上に勝ち、まだ出ていないときだけ', () => {
  assert.equal(unlocksHard({}, 'A', 7), true);
  assert.equal(unlocksHard({}, 'A', 6), false);
  assert.equal(unlocksHard({}, 'B', 10), false);
  assert.equal(unlocksHard({}, 'draw', 10), false);
  assert.equal(unlocksHard({ hardUnlocked: true }, 'A', 10), false);
});
test('settleBattle: applyOutcome と recordBattle を続けたのと同じ', () => {
  const save = { ...newSave(), roster: { 'nakata-sr': { awaken: 0, exp: 0, points: {} } } };
  for (const winner of ['A', 'B', 'draw']) {
    for (const surrendered of [false, true]) {
      const args = { ids: ['nakata-sr'], winner, mySide: 'A', alive: 2, stoneMult: 1.5 };
      const r = applyOutcome(save, args);
      const k = recordBattle(r.save, 'cpu', resultOf(winner, 'A'), { surrendered });
      assert.deepEqual(settleBattle(save, { ...args, mode: 'cpu', surrendered }), { save: k.save, text: [outcomeText(r), rankText(k)].filter(Boolean).join('・') });
    }
  }
});
