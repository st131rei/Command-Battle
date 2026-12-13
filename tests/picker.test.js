import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPicker, currentUnit, skillOptions, chooseSkill, targetOptions, chooseTarget, back, isComplete, commandsOf, focus, tapUnit } from '../src/ui/picker.js';
import { getUnit } from '../src/battle/state.js';
import { battle } from './helpers.js';

const kill = (s, id) => { const u = getUnit(s, id); u.alive = false; u.hp = 0; };

test('生存している自分の3人を順に選ぶ。倒れた味方は飛ばす', () => {
  const s = battle();
  kill(s, 'A1');
  let p = createPicker(s, 'A');
  assert.equal(currentUnit(p), 'A0');
  p = chooseSkill(s, p, 1);            // guard(自分)→ 即確定
  assert.equal(currentUnit(p), 'A2');
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), null);
  assert.equal(isComplete(p), true);
});

test('MP不足の技・ゲージ不足の必殺技は enabled: false で、選んでも進まない', () => {
  const s = battle();
  getUnit(s, 'A0').mp = 0;
  let p = createPicker(s, 'A');
  const opts = skillOptions(s, p);
  assert.deepEqual(opts.map(o => o.enabled), [true, false, false, false]);
  assert.equal(opts[0].name, '仮タックル');
  assert.equal(chooseSkill(s, p, 1), p);
  assert.equal(chooseSkill(s, p, 3), p);
  getUnit(s, 'A0').gauge = 80;
  assert.equal(skillOptions(s, p)[3].enabled, true);
});

test('単体技は対象待ちになり、生存している敵だけが対象候補', () => {
  const s = battle();
  kill(s, 'B1');
  let p = chooseSkill(s, createPicker(s, 'A'), 0);
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(targetOptions(s, p), ['B0', 'B2']);
  assert.equal(chooseTarget(s, p, 'B1'), p);
  assert.equal(chooseTarget(s, p, 'A1'), p);
  p = chooseTarget(s, p, 'B2');
  assert.equal(currentUnit(p), 'A1');
  assert.deepEqual(commandsOf(p), { A0: { skill: 0, target: 'B2' } });
});

test('味方向けの技は味方が対象候補', () => {
  const s = battle();
  const p = chooseSkill(s, createPicker(s, 'A'), 2);   // buff ally
  assert.deepEqual(targetOptions(s, p), ['A0', 'A1', 'A2']);
});

test('全体技・自分技は対象なしで確定', () => {
  const s = battle([{ charId: 'p1-ssr' }, {}, {}]);
  let p = chooseSkill(s, createPicker(s, 'A'), 2);    // p1-ssr 技3 = 敵全体
  assert.deepEqual(commandsOf(p), { A0: { skill: 2, target: null } });
  assert.deepEqual(targetOptions(s, p), []);
  p = chooseSkill(s, p, 1);                             // A1 guard
  assert.deepEqual(commandsOf(p).A1, { skill: 1, target: null });
});

test('back: 対象待ちを取り消す / 1人前に戻る', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = chooseSkill(s, p, 0);
  p = back(p);
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(targetOptions(s, p), []);
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), 'A1');
  p = back(p);
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(commandsOf(p), {});
  assert.equal(back(createPicker(s, 'A')).index, 0);
});

test('全員選ぶと isComplete、commandsOf が3件', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  for (let i = 0; i < 3; i++) p = chooseTarget(s, chooseSkill(s, p, 0), 'B0');
  assert.equal(isComplete(p), true);
  assert.equal(Object.keys(commandsOf(p)).length, 3);
});

test('途中までの commandsOf は確定ぶんだけ', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B1');
  p = chooseSkill(s, p, 0);   // A1 は対象待ち
  assert.deepEqual(commandsOf(p), { A0: { skill: 0, target: 'B1' } });
  assert.equal(isComplete(p), false);
});

test('B 側の Picker は B の3人だけを扱う', () => {
  const s = battle();
  const p = createPicker(s, 'B');
  assert.deepEqual(p.order, ['B0', 'B1', 'B2']);
  assert.deepEqual(targetOptions(s, chooseSkill(s, p, 0)), ['A0', 'A1', 'A2']);
});

// p2-sr: 技0 仮タックル(敵単体) / 技1 仮かばう(自分) / 技2 仮まもり(味方単体) / 技3 必殺
test('2人目→1人目の順でも選べ、全員そろうと完了', () => {
  const s = battle();
  let p = focus(s, createPicker(s, 'A'), 'A1');
  assert.equal(currentUnit(p), 'A1');
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), 'A2');      // 後ろの未選択を優先
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), 'A0');      // 後ろに無ければ先頭から
  assert.equal(isComplete(p), false);
  p = chooseSkill(s, p, 1);
  assert.equal(isComplete(p), true);
  assert.equal(currentUnit(p), null);
});

test('選び終えたキャラを focus して選び直すと上書きされ、他の選択は残る', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = chooseSkill(s, p, 1);                // A0 かばう
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B0'); // A1 タックル→B0
  p = focus(s, p, 'A0');
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(commandsOf(p).A0, { skill: 1, target: null });
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B2');
  assert.deepEqual(commandsOf(p), { A0: { skill: 0, target: 'B2' }, A1: { skill: 0, target: 'B0' } });
  assert.equal(currentUnit(p), 'A2');
});

test('focus は対象待ちを取り消し、自分の側にいないキャラなら何もしない', () => {
  const s = battle();
  let p = chooseSkill(s, createPicker(s, 'A'), 0);
  assert.equal(focus(s, p, 'B0'), p);
  p = focus(s, p, 'A0');
  assert.equal(p.pendingSkill, null);
});

test('時間切れ用の commandsOf に順不同で選んだ分が全部入る', () => {
  const s = battle();
  let p = focus(s, createPicker(s, 'A'), 'A2');
  p = chooseSkill(s, p, 1);
  p = focus(s, p, 'A0');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B1');
  assert.deepEqual(commandsOf(p), { A2: { skill: 1, target: null }, A0: { skill: 0, target: 'B1' } });
});

test('味方対象の技を選んでいる最中の味方タップは対象選択になる', () => {
  const s = battle();
  let p = chooseSkill(s, createPicker(s, 'A'), 2);  // A0 仮まもり(味方)
  p = tapUnit(s, p, 'A2');
  assert.deepEqual(commandsOf(p).A0, { skill: 2, target: 'A2' });
  assert.equal(currentUnit(p), 'A1');
});

test('対象選択中でなければ味方タップは focus、相手タップは何もしない', () => {
  const s = battle();
  const p0 = createPicker(s, 'A');
  assert.equal(currentUnit(tapUnit(s, p0, 'A2')), 'A2');
  assert.equal(tapUnit(s, p0, 'B1'), p0);
  const p1 = chooseSkill(s, p0, 0);                  // 敵単体の対象待ち
  assert.deepEqual(commandsOf(tapUnit(s, p1, 'B1')).A0, { skill: 0, target: 'B1' });
  assert.equal(currentUnit(tapUnit(s, p1, 'A1')), 'A1'); // 敵対象待ちで味方タップ → 切り替え
});

// ---- 前回の対象・前のターンの選択の引き継ぎ ----
test('単体技: そのキャラが前回選んだ対象が生きていれば自動で入り、次のキャラへ進む', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B2');   // A0 → B2
  p = focus(s, p, 'A0');
  p = chooseSkill(s, p, 0);
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B2' });
  assert.equal(currentUnit(p), 'A1');
});

test('前回の対象はキャラごと。別のキャラには効かない', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B2');   // A0 → B2
  p = chooseSkill(s, p, 0);                                                 // A1 は覚えていない
  assert.equal(currentUnit(p), 'A1');
  assert.equal(p.pendingSkill, 0);
});

test('候補が1人だけなら、その1人が自動で入る', () => {
  const s = battle();
  kill(s, 'B0'); kill(s, 'B1');
  const p = chooseSkill(s, createPicker(s, 'A'), 0);
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B2' });
  assert.equal(currentUnit(p), 'A1');
});

test('前回の対象が倒れていて候補が複数なら、今までどおり対象待ち', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B2');
  kill(s, 'B2');
  p = chooseSkill(s, focus(s, p, 'A0'), 0);
  assert.equal(p.pendingSkill, 0);
  assert.deepEqual(targetOptions(s, p), ['B0', 'B1']);
});

test('敵への対象と味方への対象は別々に覚える', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B1');   // A0 敵 → B1
  p = focus(s, p, 'A0');
  p = chooseTarget(s, chooseSkill(s, p, 2), 'A2');                          // A0 味方 → A2
  p = chooseSkill(s, focus(s, p, 'A0'), 0);
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B1' });
  p = chooseSkill(s, focus(s, p, 'A0'), 2);
  assert.deepEqual(commandsOf(p).A0, { skill: 2, target: 'A2' });
});

test('選び済みで対象のあるキャラを focus すると対象を選び直せる', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B0');
  p = focus(s, p, 'A0');
  assert.equal(p.pendingSkill, 0);
  p = tapUnit(s, p, 'B2');
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B2' });
});

test('次のターン: 前のターンの技と対象を引き継ぐ。使えない技・倒れた対象・倒れたキャラは未選択に', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B1');   // A0 タックル → B1
  p = chooseSkill(s, p, 1);                          // A1 かばう(MP5)
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B2');   // A2 タックル → B2
  getUnit(s, 'A1').mp = 0;
  kill(s, 'B2');
  const n = createPicker(s, 'A', p);
  assert.deepEqual(commandsOf(n), { A0: { skill: 0, target: 'B1' } });
  assert.equal(currentUnit(n), 'A1');
  assert.equal(n.pendingSkill, null);
  assert.equal(chooseSkill(s, focus(s, n, 'A0'), 0).picks.A0.target, 'B1');   // 前回の対象も覚えている
  kill(s, 'A0');
  assert.deepEqual(createPicker(s, 'A', p).order, ['A1', 'A2']);
  assert.equal('A0' in createPicker(s, 'A', p).picks, false);
});

test('次のターン: 全員引き継げたら最初から完了、先頭のキャラを選んだ状態', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  for (let i = 0; i < 3; i++) p = chooseSkill(s, p, 1);   // 全員かばう
  const n = createPicker(s, 'A', p);
  assert.equal(isComplete(n), true);
  assert.equal(currentUnit(n), 'A0');
  assert.equal(n.pendingSkill, null);
});
