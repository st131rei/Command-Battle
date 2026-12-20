import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOldSite, NEW_URL } from '../src/moved.js';

test('前の URL(GitHub Pages)だけを止める', () => {
  assert.equal(isOldSite('st131rei.github.io'), true);
  assert.equal(isOldSite('command-battle.zhongtianrei.workers.dev'), false);
  assert.equal(isOldSite('dev-command-battle.zhongtianrei.workers.dev'), false);
  assert.equal(isOldSite('localhost'), false);
  assert.match(NEW_URL, /^https:\/\/command-battle\./);
});
