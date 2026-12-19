import test from 'node:test';
import assert from 'node:assert/strict';
import { canChangeSave, canPreviewHome, loadSync } from '../src/game/sync.js';

test('only a local save with a valid sync history can precede cloud startup', () => {
  const record = dirty => loadSync({ getItem: () => JSON.stringify({ uid: 'a', at: 1, dirty }) });
  for (const dirty of [true, false]) {
    assert.equal(canPreviewHome(true, record(dirty)), true);
    assert.equal(canPreviewHome(false, record(dirty)), false);
  }
  assert.equal(canPreviewHome(true, record(undefined)), false);
  assert.equal(canPreviewHome(false, null), false);
});

test('writes require completed startup and an unblocked session', () => {
  assert.equal(canChangeSave(true, false), false);
  assert.equal(canChangeSave(true, true), false);
  assert.equal(canChangeSave(false, true), false);
  assert.equal(canChangeSave(false, false), true);
});
