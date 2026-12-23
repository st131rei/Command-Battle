import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isStandalone } from '../src/net/firebase.js';
import { pickConfig, PROD, DEV } from '../src/net/firebase-config.js';

test('Workers の本番と開発だけ同じホストで認証する', () => {
  for (const [prefix, config] of [['command-battle', PROD], ['dev-command-battle', DEV]]) {
    const host = prefix + '.zhongtianrei.workers.dev';
    assert.deepEqual(pickConfig(host), { ...config, authDomain: host });
    assert.equal(config.authDomain, config.projectId + '.firebaseapp.com');
  }
});

test('本番: github.io・Cloudflare の本番の URL・知らないホストは PROD', () => {
  for (const h of ['st131rei.github.io', 'command-battle.pages.dev', 'example.com', '', undefined, 'devx.example.com', 'my-dev.pages.dev', 'a.dev.pages.dev', 'dev-command-battle.evil.example.com', 'dev-other.zhongtianrei.workers.dev', '1a2b3c4d-command-battle.zhongtianrei.workers.dev'])
    assert.equal(pickConfig(h), PROD, String(h));
  assert.equal(PROD.projectId, 'ursula-fight');
});

test('開発: dev ブランチの Preview・dev. で始まるホスト・localhost・127.0.0.1 は DEV', () => {
  for (const h of ['dev.command-battle.pages.dev', 'DEV.command-battle.pages.dev', 'localhost', '127.0.0.1'])
    assert.equal(pickConfig(h), DEV, h);
  assert.notEqual(DEV.projectId, 'ursula-fight');
});

test('iOS または表示モードが standalone のときだけリダイレクトする', () => {
  assert.equal(isStandalone(true, false), true);
  assert.equal(isStandalone(undefined, true), true);
  assert.equal(isStandalone(false, false), false);
  assert.equal(isStandalone('true', false), false);
});

import { isDevSite } from '../src/net/firebase-config.js';
test('isDevSite: 開発用サイトと localhost だけ true', () => {
  for (const h of ['dev-command-battle.zhongtianrei.workers.dev', 'localhost', '127.0.0.1']) assert.equal(isDevSite(h), true, h);
  for (const h of ['command-battle.zhongtianrei.workers.dev', 'example.com', '']) assert.equal(isDevSite(h), false, h);
});
