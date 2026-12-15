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
    assert.equal(outcomeText(r), `星片 +${n}`);
  }
});

test('引き分けは何も変わらない', () => {
  const s = base();
  const r = applyOutcome(s, { ids, winner: 'draw', mySide: 'A', alive: 0 });
  assert.equal(r.save, s);
  assert.equal(outcomeText(r), '');
});

test('負け: Lv は下がらない・石も増えない(2026-12-13 Lv を下げるのをやめた)', () => {
  const s = base();
  const r = applyOutcome(s, { ids, winner: 'B', mySide: 'A', alive: 0 });
  assert.equal(r.save.stones, s.stones);
  assert.deepEqual(r.save.roster, s.roster);
  assert.equal(r.levelDown, 0);
  assert.equal(outcomeText(r), '');
});

import { startMatch, settlePending } from '../src/game/outcome.js';
import { normalize } from '../src/game/save.js';

test('途中切断は負け: 対戦中の印が残ったまま開き直すと負け(Lv は下がらない)。決着すれば印は消える', () => {
  const started = startMatch(base(), ids);
  assert.deepEqual(normalize(started).pendingMatch, { ids });   // 保存しても消えない
  const p = settlePending(started);
  assert.equal(levelOf(p.save.roster['p1-sr'].exp).level, 12);
  assert.equal('pendingMatch' in p.save, false);
  assert.match(p.note, /負け/);
  // 決着していれば何もしない
  const done = applyOutcome(started, { ids, winner: 'A', mySide: 'A', alive: 3 }).save;
  assert.equal('pendingMatch' in done, false);
  const q = settlePending(done);
  assert.equal(q.save, done);
  assert.equal(q.note, '');
});

test('見直し: 対戦中の印が新しい間は、ほかのタブがその対戦を進行中とみなす', async () => {
  const { matchLive, LIVE_MS, startMatch: sm } = await import('../src/game/outcome.js');
  const s = sm(base(), ['nakata-ssr'], 'cpu', 'abc');
  assert.equal(s.pendingMatch.id, 'abc');
  assert.ok(matchLive(s, { id: 'abc', at: 1000 }, 1000 + LIVE_MS - 1));
  assert.ok(!matchLive(s, { id: 'abc', at: 1000 }, 1000 + LIVE_MS + 1));   // 古い印: 閉じた対戦
  assert.ok(!matchLive(s, { id: 'xyz', at: 1000 }, 1000));                 // 別の対戦の印
  assert.ok(!matchLive(sm(base(), ['nakata-ssr']), { id: '', at: 1000 }, 1000));   // 印の無い古い対戦
});
