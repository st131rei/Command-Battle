import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOutcome, outcomeText } from '../src/game/outcome.js';
import { levelOf, pointsLeft, expAt } from '../src/game/growth.js';
import { newSave } from '../src/game/save.js';

const own = (exp, points = {}) => ({ awaken: 0, exp, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0, ...points } });
const base = () => ({ ...newSave(), stones: 0, roster: { 'p1-sr': own(expAt(12) + 5), 'p2-sr': own(expAt(3)), 'p3-sr': own(0) } });
const ids = ['p1-sr', 'p2-sr', 'p3-sr'];

test('勝ち: 生き残り3人で石100、2人で65、1人で30', () => {
  for (const [alive, n] of [[3, 100], [2, 65], [1, 30]]) {
    const r = applyOutcome(base(), { ids, winner: 'A', mySide: 'A', alive });
    assert.equal(r.save.stones, n);
    assert.equal(outcomeText(r), `石 +${n}`);
  }
});

test('引き分けは何も変わらない', () => {
  const s = base();
  const r = applyOutcome(s, { ids, winner: 'draw', mySide: 'A', alive: 0 });
  assert.equal(r.save, s);
  assert.equal(outcomeText(r), '');
});

test('負け: 出た3人とも Lv −5(Lv1 未満にならない)、経験値はそのレベルの始まり', () => {
  const r = applyOutcome(base(), { ids, winner: 'B', mySide: 'A', alive: 0 });
  assert.equal(r.save.stones, 0);
  assert.equal(levelOf(r.save.roster['p1-sr'].exp).level, 7);
  assert.equal(r.save.roster['p1-sr'].exp, expAt(7));
  assert.equal(levelOf(r.save.roster['p2-sr'].exp).level, 1);
  assert.equal(r.save.roster['p3-sr'].exp, 0);
  assert.equal(outcomeText(r), '出たキャラの Lv −5');
});

test('負け: 振ったポイントが足りなくなったら全部振り直しに戻る。足りていれば残す', () => {
  const s = { ...base(), roster: { 'p1-sr': own(expAt(12), { atk: 30 }), 'p2-sr': own(expAt(12), { atk: 3 }), 'p3-sr': own(0) } };
  const r = applyOutcome(s, { ids, winner: 'B', mySide: 'A', alive: 0 });
  assert.equal(r.save.roster['p1-sr'].points.atk, 0);   // Lv7 は18ポイント → 30 は多すぎ
  assert.equal(r.save.roster['p2-sr'].points.atk, 3);
  assert.ok(pointsLeft(r.save.roster['p1-sr']) >= 0);
});

import { startMatch, settlePending } from '../src/game/outcome.js';
import { normalize } from '../src/game/save.js';

test('途中切断は負け: 対戦中の印が残ったまま開き直すと、出たキャラ Lv −5。決着すれば印は消える', () => {
  const started = startMatch(base(), ids);
  assert.deepEqual(normalize(started).pendingMatch, { ids });   // 保存しても消えない
  const p = settlePending(started);
  assert.equal(levelOf(p.save.roster['p1-sr'].exp).level, 7);
  assert.equal('pendingMatch' in p.save, false);
  assert.match(p.note, /負け/);
  // 決着していれば何もしない
  const done = applyOutcome(started, { ids, winner: 'A', mySide: 'A', alive: 3 }).save;
  assert.equal('pendingMatch' in done, false);
  const q = settlePending(done);
  assert.equal(q.save, done);
  assert.equal(q.note, '');
});
