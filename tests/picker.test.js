import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPicker, currentUnit, skillOptions, chooseSkill, targetOptions, chooseTarget, isComplete, commandsOf, focus, tapUnit, suggestedTarget } from '../src/ui/picker.js';
import { getUnit } from '../src/battle/state.js';
import { battle } from './helpers.js';

test('BANした技は選べない', () => {
  const s = battle(), p = createPicker(s, 'A');
  const u = getUnit(s, 'A0');
  u.mp = 100;
  u.ban = { skill: skillOptions(s, p)[1].name, turns: 1 };
  assert.equal(skillOptions(s, p)[1].enabled, false);
  assert.equal(chooseSkill(s, p, 1), p);
});

const kill = (s, id) => { const u = getUnit(s, id); u.alive = false; u.hp = 0; };
const twice = (s, p, i) => chooseSkill(s, chooseSkill(s, p, i), i);   // 対象のない技は2回タップで確定

test('生存している自分の3人を順に選ぶ。倒れた味方は飛ばす', () => {
  const s = battle();
  kill(s, 'A1');
  let p = createPicker(s, 'A');
  assert.equal(currentUnit(p), 'A0');
  p = twice(s, p, 1);            // guard(自分)→ 2回タップで確定
  assert.equal(currentUnit(p), 'A2');
  p = twice(s, p, 1);
  assert.equal(currentUnit(p), null);
  assert.equal(isComplete(s, p), true);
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

test('全体技・自分技は1回目のタップでは確定せず、同じ技の2回目で対象なしで確定', () => {
  const s = battle([{ charId: 'p1-ssr' }, {}, {}]);
  let p = chooseSkill(s, createPicker(s, 'A'), 2);    // p1-ssr 技3 = 敵全体
  assert.deepEqual(commandsOf(p), {});
  assert.equal(currentUnit(p), 'A0');
  assert.equal(p.pendingSkill, 2);
  assert.deepEqual(targetOptions(s, p), []);
  assert.equal(currentUnit(chooseSkill(s, p, 1)), 'A0');   // 別の技に替えても確定しない
  p = chooseSkill(s, p, 2);
  assert.deepEqual(commandsOf(p), { A0: { skill: 2, target: null } });
  assert.deepEqual(targetOptions(s, p), []);
  p = twice(s, p, 1);                             // A1 guard
  assert.deepEqual(commandsOf(p).A1, { skill: 1, target: null });
});

test('全員選ぶと isComplete、commandsOf が3件', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  for (let i = 0; i < 3; i++) p = chooseTarget(s, chooseSkill(s, p, 0), 'B0');
  assert.equal(isComplete(s, p), true);
  assert.equal(Object.keys(commandsOf(p)).length, 3);
});

test('途中までの commandsOf は確定ぶんだけ', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B1');
  p = chooseSkill(s, p, 0);   // A1 は対象待ち
  assert.deepEqual(commandsOf(p), { A0: { skill: 0, target: 'B1' } });
  assert.equal(isComplete(s, p), false);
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
  p = twice(s, p, 1);
  assert.equal(currentUnit(p), 'A2');      // 後ろの未選択を優先
  p = twice(s, p, 1);
  assert.equal(currentUnit(p), 'A0');      // 後ろに無ければ先頭から
  assert.equal(isComplete(s, p), false);
  p = twice(s, p, 1);
  assert.equal(isComplete(s, p), true);
  assert.equal(currentUnit(p), 'A1');      // 全員そろっても、順番どおり次のキャラを見直せる
});

test('選び終えたキャラを focus して選び直すと上書きされ、他の選択は残る', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = twice(s, p, 1);                // A0 かばう
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B0'); // A1 タックル→B0
  p = focus(s, p, 'A0');
  assert.equal(currentUnit(p), 'A0');
  assert.deepEqual(commandsOf(p).A0, { skill: 1, target: null });
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B2');
  assert.deepEqual(commandsOf(p), { A0: { skill: 0, target: 'B2' }, A1: { skill: 0, target: 'B0' } });
  assert.equal(currentUnit(p), 'A1');      // 選び済みでも順番どおり次のキャラへ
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
  p = twice(s, p, 1);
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
test('単体技: 技を選んでも確定せず、前回の対象が「おすすめ」になる。対象をタップすると確定', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B2');   // A0 → B2
  p = focus(s, p, 'A0');
  p = chooseSkill(s, p, 1);                       // いったん別の技
  p = chooseSkill(s, p, 0);
  assert.equal(currentUnit(p), 'A0');
  assert.equal(p.pendingSkill, 0);
  assert.equal(suggestedTarget(s, p), 'B2');
  assert.equal(chooseSkill(s, p, 0).pendingSkill, 0);   // 単体技は2回タップでは確定しない
  assert.equal(currentUnit(chooseSkill(s, p, 0)), 'A0');
  p = tapUnit(s, p, 'B2');
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B2' });
  assert.equal(currentUnit(p), 'A1');
});

test('前回の対象はキャラごと。別のキャラには効かない', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B2');   // A0 → B2
  p = chooseSkill(s, p, 0);                                                 // A1 は覚えていない
  assert.equal(currentUnit(p), 'A1');
  assert.equal(suggestedTarget(s, p), null);
});

test('候補が1人だけなら、その1人がおすすめになる(確定は対象タップ)', () => {
  const s = battle();
  kill(s, 'B0'); kill(s, 'B1');
  const p = chooseSkill(s, createPicker(s, 'A'), 0);
  assert.equal(suggestedTarget(s, p), 'B2');
  assert.deepEqual(commandsOf(p), {});
  assert.deepEqual(commandsOf(tapUnit(s, p, 'B2')).A0, { skill: 0, target: 'B2' });
});

test('前回の対象が倒れていて候補が複数なら、今までどおり対象待ち', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B2');
  kill(s, 'B2');
  p = chooseSkill(s, focus(s, p, 'A0'), 0);
  assert.equal(p.pendingSkill, 0);
  assert.equal(suggestedTarget(s, p), null);
  assert.deepEqual(targetOptions(s, p), ['B0', 'B1']);
});

test('敵への対象と味方への対象は別々に覚える', () => {
  const s = battle();
  let p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 0), 'B1');   // A0 敵 → B1
  p = focus(s, p, 'A0');
  p = chooseTarget(s, chooseSkill(s, p, 2), 'A2');                          // A0 味方 → A2
  assert.equal(suggestedTarget(s, chooseSkill(s, focus(s, p, 'A0'), 0)), 'B1');
  assert.equal(suggestedTarget(s, chooseSkill(s, focus(s, p, 'A0'), 2)), 'A2');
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
  p = twice(s, p, 1);                          // A1 かばう(MP5)
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B2');   // A2 タックル → B2
  getUnit(s, 'A1').mp = 0;
  kill(s, 'B2');
  const n = createPicker(s, 'A', p);
  assert.deepEqual(commandsOf(n), { A0: { skill: 0, target: 'B1' } });
  assert.equal(currentUnit(n), 'A0');      // 未選択のキャラがいても、ターンの最初は先頭のキャラから
  assert.equal(n.pendingSkill, 0);         // 引き継いだ単体技は相手をタップすれば選び直せる
  assert.equal(suggestedTarget(s, chooseSkill(s, focus(s, n, 'A0'), 1)), null);
  assert.equal(suggestedTarget(s, chooseSkill(s, focus(s, n, 'A0'), 0)), 'B1');   // 前回の対象も覚えている
  kill(s, 'A0');
  assert.deepEqual(createPicker(s, 'A', p).order, ['A1', 'A2']);
  assert.equal('A0' in createPicker(s, 'A', p).picks, false);
});

test('次のターン: 全員引き継げたら最初から完了、先頭のキャラを選んだ状態', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  for (let i = 0; i < 3; i++) p = twice(s, p, 1);   // 全員かばう
  const n = createPicker(s, 'A', p);
  assert.equal(isComplete(s, n), true);
  assert.equal(currentUnit(n), 'A0');
  assert.equal(n.pendingSkill, null);
});

test('対象のない技を選んでいる間に味方をタップすると、対象ではなくキャラの切り替え', () => {
  const s = battle();
  const p = chooseSkill(s, createPicker(s, 'A'), 1);   // A0 かばう(1回目)
  assert.deepEqual(targetOptions(s, p), []);
  const q = tapUnit(s, p, 'A2');
  assert.equal(currentUnit(q), 'A2');
  assert.deepEqual(commandsOf(q), {});
});

test('選び済みの対象なし技のキャラを focus しても、1回のタップでは確定し直さない', () => {
  const s = battle();
  let p = twice(s, createPicker(s, 'A'), 1);           // A0 かばう
  p = focus(s, p, 'A0');
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), 'A0');
  p = chooseSkill(s, p, 1);
  assert.equal(currentUnit(p), 'A1');
});

test('決めたら、選び済みのキャラでも順番どおり次のキャラの技選択に移る(最後のキャラの後は未選択のキャラ、全員済みなら完了)', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  for (let i = 0; i < 3; i++) p = twice(s, p, 1);   // 全員かばう
  const n = createPicker(s, 'A', p);                // 次のターン: 全員引き継ぎ、A0 から
  let q = chooseTarget(s, chooseSkill(s, n, 0), 'B1');
  assert.equal(currentUnit(q), 'A1');
  assert.equal(q.pendingSkill, null);
  q = twice(s, q, 1);
  assert.equal(currentUnit(q), 'A2');
  q = twice(s, q, 1);
  assert.equal(currentUnit(q), null);
  assert.equal(isComplete(s, q), true);
});

test('次のキャラが単体技を引き継いでいれば、その対象を選び直せる状態で移る', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = twice(s, p, 1);
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B2');
  p = twice(s, p, 1);
  const n = createPicker(s, 'A', p);
  const q = twice(s, n, 1);                         // A0 を決め直す
  assert.equal(currentUnit(q), 'A1');
  assert.equal(q.pendingSkill, 0);
  assert.equal(suggestedTarget(s, q), 'B2');
});

test('最後のキャラを決めたとき、未選択のキャラがいればそこへ戻る', () => {
  const s = battle();
  let p = focus(s, createPicker(s, 'A'), 'A2');
  p = twice(s, p, 1);
  assert.equal(currentUnit(p), 'A0');
});

test('前のターンから引き継いでいても、技を1回押しただけ(決めていない)の間は完了にしない', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  for (let i = 0; i < 3; i++) p = twice(s, p, 1);
  let n = createPicker(s, 'A', p);
  assert.equal(isComplete(s, n), true);
  n = chooseSkill(s, n, 0);                          // A0 攻撃を押したが対象をまだ選んでいない
  assert.equal(isComplete(s, n), false);
  assert.deepEqual(commandsOf(n).A0, { skill: 1, target: null });   // 時間切れなら引き継いだ技のまま
  n = chooseTarget(s, n, 'B0');
  assert.equal(isComplete(s, n), true);
});

test('かばうを1回押しただけの間は完了にしない(2回目で完了)', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B1');
  p = twice(s, p, 1);
  p = twice(s, p, 1);
  let n = createPicker(s, 'A', p);
  n = chooseSkill(s, n, 1);
  assert.equal(isComplete(s, n), false);
  n = chooseSkill(s, n, 1);
  assert.equal(isComplete(s, n), true);
});

test('味方向けの技を選び済みのキャラに移っても対象待ちにしない(味方の札のタップは切り替え)', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 2), 'A0');   // A0 まもり → A0
  p = twice(s, p, 1);
  p = twice(s, p, 1);
  const n = createPicker(s, 'A', p);
  let q = focus(s, n, 'A0');
  assert.equal(q.pendingSkill, null);
  q = tapUnit(s, q, 'A2');
  assert.equal(currentUnit(q), 'A2');
  assert.deepEqual(commandsOf(q).A0, { skill: 2, target: 'A0' });
  const r = twice(s, n, 1);                           // A0 を決め直す → A1 へ
  assert.equal(currentUnit(r), 'A1');
  // 味方の技を選び直すときは技をもう一度押してから味方をタップ
  const t = tapUnit(s, chooseSkill(s, focus(s, n, 'A0'), 2), 'A2');
  assert.deepEqual(commandsOf(t).A0, { skill: 2, target: 'A2' });
});

test('ターンの最初は必ず先頭のキャラ(生きている中で一番前)の技選択から。単体技を引き継いでいれば相手を選び直せる状態', () => {
  const s = battle();
  let p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B1');
  p = twice(s, p, 1);
  let n = createPicker(s, 'A', p);                  // A2 は未選択
  assert.equal(currentUnit(n), 'A0');
  assert.equal(n.pendingSkill, 0);
  kill(s, 'A0');
  n = createPicker(s, 'A', p);
  assert.equal(currentUnit(n), 'A1');
});

// ---- 特性スモール(2回行動)・アンカー ----
import { toggleAnchor, isSecondStage, toggleStage } from '../src/ui/picker.js';

test('スモール: 1回目を決めると同じキャラの2回目に移り、2回目を決めると次のキャラへ', () => {
  const s = battle();
  getUnit(s, 'A0').trait2 = 'small';
  let p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B1');
  assert.equal(currentUnit(p), 'A0');
  assert.equal(isSecondStage(p), true);
  p = twice(s, p, 1);
  assert.equal(currentUnit(p), 'A1');
  assert.equal(isSecondStage(p), false);
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B1', second: { skill: 1, target: null } });
});

test('スモール: 2回目が決まるまで完了にしない。2回目は MP を1回目のぶん引いて判定し、必殺技は1回だけ', () => {
  const s = battle();
  const a0 = getUnit(s, 'A0'); a0.trait2 = 'small'; a0.mp = 10; a0.gauge = a0.gaugeMax;
  let p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 3), 'B0');          // 1回目 必殺
  assert.deepEqual(skillOptions(s, p).map(o => o.enabled), [true, true, true, false]);
  p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 2), 'A1');          // 1回目 まもり(MP10)
  assert.deepEqual(skillOptions(s, p).map(o => o.enabled), [true, false, false, true]);
  for (const id of ['A1', 'A2']) { p = focus(s, p, id); p = twice(s, p, 1); }
  assert.equal(isComplete(s, p), false);                     // A0 の2回目がまだ
  p = chooseTarget(s, chooseSkill(s, focus(s, p, 'A0'), 2), 'A1');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B0');
  assert.equal(isComplete(s, p), true);
});

test('スモール: HP が80%未満なら2回目はない(1回目で次のキャラへ)', () => {
  const s = battle();
  const a0 = getUnit(s, 'A0'); a0.trait2 = 'small'; a0.hp = Math.floor(a0.stats.hp * 0.5);
  const p = twice(s, createPicker(s, 'A'), 1);
  assert.equal(currentUnit(p), 'A1');
});

test('アンカー: 「最後に動く」の切り替えは特性を持つキャラだけ、commandsOf に anchor が付き、次のターンに引き継ぐ', () => {
  const s = battle();
  getUnit(s, 'A0').trait2 = 'anchor';
  let p = createPicker(s, 'A');
  assert.equal(toggleAnchor(s, p, 'A1'), p);
  p = toggleAnchor(s, p, 'A0');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B0');
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B0', anchor: true });
  const n = createPicker(s, 'A', p);
  assert.equal(commandsOf(n).A0.anchor, true);
  assert.equal(commandsOf(toggleAnchor(s, n, 'A0')).A0.anchor, undefined);
});

test('スモール: 前のターンの1回目だけ引き継いだときも、次のターンは1回目から選び直せる', () => {
  const s = battle();
  const a0 = getUnit(s, 'A0'); a0.trait2 = 'small';
  a0.hp = Math.floor(a0.stats.hp * 0.5);                // HP 80%未満: 2回目なし
  let p = twice(s, createPicker(s, 'A'), 1);            // 1回目 かばう
  for (const id of ['A1', 'A2']) p = twice(s, focus(s, p, id), 1);
  a0.hp = a0.stats.hp;                                  // 次のターンは2回動ける
  const n = createPicker(s, 'A', p);
  assert.equal(currentUnit(n), 'A0');
  assert.equal(isSecondStage(n), false);
  const m = chooseTarget(s, chooseSkill(s, n, 0), 'B1'); // 1回目をタックルに変えられる
  assert.deepEqual(commandsOf(m).A0, { skill: 0, target: 'B1' });
  assert.equal(isSecondStage(m), true);
});

test('スモール: 2回目を選んでいる途中でも、1回目に戻って選び直せる', () => {
  const s = battle();
  getUnit(s, 'A0').trait2 = 'small';
  let p = twice(s, createPicker(s, 'A'), 1);             // 1回目 かばう → 2回目へ
  assert.equal(isSecondStage(p), true);
  p = toggleStage(s, p);
  assert.equal(isSecondStage(p), false);
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B1');
  assert.deepEqual(commandsOf(p).A0, { skill: 0, target: 'B1' });
  assert.equal(isSecondStage(p), true);                  // 1回目を決め直すと2回目へ
  assert.equal(isSecondStage(toggleStage(s, focus(s, p, 'A1'))), false);   // スモールでないキャラは変わらない
});

test('スモール: 2回目の途中で他のキャラに切り替えて戻ると、2回目から選び直せる', () => {
  const s = battle();
  getUnit(s, 'A0').trait2 = 'small';
  let p = createPicker(s, 'A');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B1');   // 1回目を決めて2回目へ
  p = focus(s, p, 'A1');
  assert.equal(isSecondStage(p), false);
  p = focus(s, p, 'A0');
  assert.equal(isSecondStage(p), true);
  p = twice(s, p, 1);
  assert.deepEqual(commandsOf(p).A0.second, { skill: 1, target: null });
});

import { setDelay } from '../src/ui/picker.js';

test('時間指定便は宛先と一緒に届くターンを覚える', () => {
  const s = battle([{ charId: 'ogata-ssr-post' }]);
  s.units[0].mp = 50;
  const p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 1), 'B0');
  assert.equal(commandsOf(p).A0.delay, 2);
  const q = setDelay(s, p, 'A0', 3);
  assert.equal(commandsOf(q).A0.delay, 3);
  assert.equal(createPicker(s, 'A', q).picks.A0.delay, 3);
  // 技を押して対象を待っている間に選んでもよい
  const r = setDelay(s, chooseSkill(s, createPicker(s, 'A'), 1), 'A0', 1);
  assert.equal(commandsOf(chooseTarget(s, r, 'B0')).A0.delay, 1);
  kill(s, 'B0');
  assert.equal(createPicker(s, 'A', q).picks.A0, undefined);
});

import { setBan } from '../src/ui/picker.js';
import { skillsOf } from '../src/battle/state.js';

test('BANは対象を決めてから直近の技を初期選択し、変更できる', () => {
  const s = battle([{ charId: 'kinpara-ssr-bd' }, {}]);
  s.units[0].mp = 50;
  const t = getUnit(s, 'B0');
  t.lastSkill = skillsOf(t)[2].name;
  const p = chooseTarget(s, chooseSkill(s, createPicker(s, 'A'), 1), t.id);
  assert.equal(currentUnit(p), 'A0');
  assert.equal(commandsOf(p).A0.ban, 2);
  const q = setBan(s, p, 'A0', 0);
  assert.equal(commandsOf(q).A0.ban, 0);
  assert.equal(currentUnit(q), 'A1');
});

// 2026-12-28 ユーザー指示: 前のターンから引き継いだ「最後に動く」は必殺技には効かない(そのターンにオンにしたときだけ)
const pickSpecial = (s, p) => {
  const q = chooseSkill(s, p, 3);
  return targetOptions(s, q).length ? chooseTarget(s, q, 'B0') : chooseSkill(s, q, 3);
};
const anchorTurn = () => {
  const s = battle();
  const a0 = getUnit(s, 'A0'); a0.trait2 = 'anchor'; a0.gauge = a0.gaugeMax;
  let p = toggleAnchor(s, createPicker(s, 'A'), 'A0');
  p = chooseTarget(s, chooseSkill(s, p, 0), 'B0');
  return { s, n: createPicker(s, 'A', p) };   // 次のターン: 最後に動くを引き継いでいる
};

test('アンカー: 引き継いだ「最後に動く」は、必殺技を選ぶと外れる', () => {
  const { s, n } = anchorTurn();
  assert.equal(n.anchors.A0, true);
  const p = pickSpecial(s, n);
  assert.equal(p.picks.A0.skill, 3);
  assert.equal(p.anchors.A0, undefined);
  assert.equal(commandsOf(p).A0.anchor, undefined);
});

test('アンカー: 必殺技を選んでからオンにすれば、必殺技も最後に動く', () => {
  const { s, n } = anchorTurn();
  const p = toggleAnchor(s, pickSpecial(s, n), 'A0');
  assert.equal(commandsOf(p).A0.anchor, true);
});

test('アンカー: そのターンにオンにしてから必殺技を選んでも、最後に動く', () => {
  const { s, n } = anchorTurn();
  const on = toggleAnchor(s, toggleAnchor(s, n, 'A0'), 'A0');   // 一度外して、またオン
  assert.equal(commandsOf(pickSpecial(s, on)).A0.anchor, true);
  // 必殺技を押して対象を待っている間にオンにしても同じ
  const q = toggleAnchor(s, toggleAnchor(s, chooseSkill(s, n, 3), 'A0'), 'A0');
  const p = targetOptions(s, q).length ? chooseTarget(s, q, 'B0') : chooseSkill(s, q, 3);
  assert.equal(commandsOf(p).A0.anchor, true);
});

test('アンカー: 引き継いだ「最後に動く」は、必殺技でない技にはそのまま効く', () => {
  const { s, n } = anchorTurn();
  const p = chooseTarget(s, chooseSkill(s, n, 0), 'B1');
  assert.equal(commandsOf(p).A0.anchor, true);
});

test('アンカー: 前のターンの必殺技を引き継いだら、引き継いだ「最後に動く」は外れる', () => {
  const s = battle();
  const a0 = getUnit(s, 'A0'); a0.trait2 = 'anchor'; a0.gauge = a0.gaugeMax;
  const p = toggleAnchor(s, pickSpecial(s, createPicker(s, 'A')), 'A0');
  assert.equal(commandsOf(p).A0.anchor, true);
  const n = createPicker(s, 'A', p);
  assert.equal(n.picks.A0.skill, 3);
  assert.equal(commandsOf(n).A0.anchor, undefined);
});
