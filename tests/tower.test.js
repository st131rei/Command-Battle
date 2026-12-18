import { startMatch, settlePending } from '../src/game/outcome.js';
import { activeTeam } from '../src/game/teams.js';
import { towerSelection } from '../src/ui/tower-screen.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSave, normalize } from '../src/game/save.js';
import { finishTowerMatch, floorOf, buildTowerTeam, normalizeTower, canChallenge, settleTower, towerProblem } from '../src/game/tower.js';

test('別タブが先に勝ったら古い対戦の精算を拒み、再挑戦でも報酬なし', () => {
  const pending = startMatch(newSave(), [], 'tower', 'first');
  const win = finishTowerMatch(pending, 'first', 1, 'A');
  const latest = normalize(win.save);
  assert.equal(finishTowerMatch(latest, 'first', 1, 'A'), null);
  const again = finishTowerMatch(startMatch(latest, [], 'tower', 'second'), 'second', 1, 'A');
  assert.deepEqual(again.save, latest);
  assert.equal(latest.drops, 1);
  assert.equal(latest.stones, pending.stones + 100);
  assert.deepEqual(latest.records, pending.records);
  assert.equal(latest.playerExp, pending.playerExp);
});

test('塔の中断は負け。報酬・戦績・ランクに影響しない', () => {
  const s = newSave();
  const r = settlePending(normalize(startMatch(s, [], 'tower', 'tab1')));
  assert.match(r.note, /負け/);
  assert.deepEqual(r.save, s);
});

test('編成なしは挑めず、最上階クリア後も選択は30階まで', () => {
  const s = newSave();
  assert.equal(activeTeam(s), null);
  assert.deepEqual(towerSelection(s), { n: 1, problem: '編成が必要です', disabled: true });
  assert.equal(towerSelection({ ...s, tower: { best: 30, cleared: [30] } }).n, 30);
});

test('30階の強さ・縛り・報酬と固定編成', () => {
  const floors = Array.from({ length: 30 }, (_, i) => floorOf(i + 1));
  assert.ok(floors.every((f, i) => !i || f.power > floors[i - 1].power));
  assert.equal(floors.reduce((sum, f) => sum + f.reward.drops, 0), 36);
  assert.deepEqual([5, 15, 25].map(n => floorOf(n).rule), ['one-ssr', 'no-heal', 'no-guard']);
  assert.ok(Object.values(floorOf(9).deep).every(x => x === 0));
  assert.ok(floorOf(10).boss && floorOf(10).deep.dmgUp > 0);
  assert.deepEqual(buildTowerTeam(7), buildTowerTeam(7));
  assert.deepEqual(buildTowerTeam(30)[0].deep, floorOf(30).deep);
});

test('壊れた進行は有効な階だけ残す', () => {
  assert.deepEqual(normalizeTower({ best: 'x', cleared: [3, 3, 0, 31, 'a'] }), { best: 3, cleared: [3] });
  assert.deepEqual(normalizeTower({ best: 99, cleared: [1.5, '1'] }), { best: 0, cleared: [] });
});

test('初勝利は読み直しても一度だけ。飛び級・敗北・編成なし・31階', () => {
  const s = newSave();
  assert.ok(canChallenge(s, 1));
  assert.ok(!canChallenge(s, 2));
  assert.equal(towerProblem(s, 1, null), '編成が必要です');
  assert.equal(settleTower(s, 2, true).save, s);
  assert.equal(settleTower(s, 1, false).save, s);
  const win = settleTower(s, 1, true);
  assert.ok(win.first);
  assert.equal(win.save.stones, s.stones + 100);
  const loaded = normalize(win.save);
  assert.deepEqual(loaded.tower, { best: 1, cleared: [1] });
  const again = settleTower(loaded, 1, true);
  assert.equal(again.first, false);
  assert.equal(again.save.drops, 1);
  assert.ok(!canChallenge({ tower: { best: 30 } }, 31));
});
