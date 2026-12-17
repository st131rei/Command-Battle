import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickConfig, PROD, DEV } from '../src/net/firebase-config.js';

test('本番: github.io・Cloudflare の本番の URL・知らないホストは PROD', () => {
  for (const h of ['st131rei.github.io', 'command-battle.pages.dev', 'example.com', '', undefined, 'devx.example.com', 'my-dev.pages.dev', 'a.dev.pages.dev', 'command-battle.zhongtianrei.workers.dev', 'dev-command-battle.evil.example.com', 'dev-other.zhongtianrei.workers.dev', '1a2b3c4d-command-battle.zhongtianrei.workers.dev'])
    assert.equal(pickConfig(h), PROD, String(h));
  assert.equal(PROD.projectId, 'ursula-fight');
});

test('開発: dev ブランチの Preview・dev. で始まるホスト・localhost・127.0.0.1 は DEV', () => {
  for (const h of ['dev-command-battle.zhongtianrei.workers.dev', 'dev.command-battle.pages.dev', 'DEV.command-battle.pages.dev', 'localhost', '127.0.0.1'])
    assert.equal(pickConfig(h), DEV, h);
  assert.notEqual(DEV.projectId, 'ursula-fight');
});
