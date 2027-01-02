import { installDom } from './fake-dom.js';
import { card } from '../src/ui/gacha-screen.js';
import { flipDelay } from '../src/ui/gacha-reveal.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSave, PULL_COST } from '../src/game/save.js';
import { banners, TEACHER_RATE, rollTeacher, pullTeacher } from '../src/game/gacha.js';

test('教師ガチャは右端。1%をふかせ以外の5人に均等配分', () => {
  assert.deepEqual(banners().at(-1), { id: 'teacher', name: '教師ガチャ' });
  assert.equal(TEACHER_RATE, 0.01);
  ['kamata', 'okuyama', 'fujisaki', 'hagiwara', 'hozumi'].forEach((id, i) => {
    const seq = [0.005, (i + 0.5) / 5];
    assert.deepEqual(rollTeacher(() => seq.shift()), { kind: 'teacher', id });
  });
  for (const [r, count] of [[0.02, 1], [0.01, 1], [0.999, 10]]) {
    assert.deepEqual(rollTeacher(() => r), { kind: 'candy', count });
  }
});

test('初回は入手、同じ10連内でも重複は飴50個', () => {
  const { save, results } = pullTeacher(newSave(), 10, () => 0);
  assert.ok(save.teachers.includes('kamata'));
  assert.equal(results[0].kind, 'teacher');
  assert.deepEqual(results[1], { kind: 'candy', count: 50, dup: 'kamata' });
  assert.equal(save.candy, 450);
});

test('10連の確定枠なし。残高不足と不正回数は変更なし', () => {
  const s = newSave();
  const { save, results } = pullTeacher(s, 10, () => 0.5);
  assert.equal(save.stones, s.stones - 10 * PULL_COST);
  assert.equal(results.length, 10);
  assert.ok(results.every(r => r.kind === 'candy'));
  assert.equal(save.candy, 60);
  const poor = { ...s, stones: 0 };
  assert.equal(pullTeacher(poor, 1, () => 0).save, poor);
  assert.equal(pullTeacher(s, 2, () => 0).save, s);
});

test('先生の札は画像がなくても名前を表示し、SRと同じ時間光る', t => {
  const doc = installDom(t);
  const face = card({ kind: 'teacher', id: 'kamata' }, 0);
  assert.equal(doc.images[0].src, 'assets/chars/t-kamata.jpg');
  doc.images[0].dispatchEvent({ type: 'error' });
  assert.match(face.querySelector('.ph').textContent, /かまた/);
  assert.match(face.textContent, /NEW/);
  assert.equal(flipDelay('teacher'), flipDelay('SR'));
});
