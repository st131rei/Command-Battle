import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFeedback, canSend, createErrorLog } from '../src/game/feedback.js';

test('本文とエラーを整形し、未知の種類はその他にする', () => {
  const errors = Array.from({ length: 7 }, (_, i) => String(i).repeat(350));
  const p = buildFeedback({ kind: 'zzz', text: '  ' + 'あ'.repeat(1200), errors, now: 42 });
  assert.equal(p.kind, 'other');
  assert.equal(p.at, 42);
  assert.equal(p.text, 'あ'.repeat(1000));
  assert.equal(buildFeedback({ text: ' a ' }).text, 'a');
  assert.deepEqual(p.errors, errors.slice(2).map(e => e.slice(0, 300)));
});

test('空白と送信後30秒未満を拒否する', () => {
  assert.equal(canSend('  ', 0, 1e9), false);
  assert.equal(canSend('a', 1000, 30999), false);
  assert.equal(canSend('a', 1000, 31000), true);
});

test('エラーは最新5件を保持する', () => {
  const log = createErrorLog();
  for (const e of 'abcdef') log.push(e);
  assert.deepEqual(log.list(), [...'bcdef']);
});
