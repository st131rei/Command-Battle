import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOCOL, CODE_CHARS, makeRoomCode, normalizeCode, peerIdOf, inviteUrl, parseInvite, validMessage,
} from '../src/net/protocol.js';

const F = { charId: 'p1-sr', stats: { hp: 1 } };

test('部屋コードは CODE_CHARS の4文字', () => {
  let i = 0;
  const code = makeRoomCode(() => [0, 0.5, 0.99, 0.2][i++]);
  assert.equal(code.length, 4);
  for (const ch of code) assert.ok(CODE_CHARS.includes(ch));
  assert.equal(code[0], CODE_CHARS[0]);
  assert.equal(code[2], CODE_CHARS[CODE_CHARS.length - 1]);
});

test('normalizeCode: 小文字・空白を許し、不正なら null', () => {
  assert.equal(normalizeCode(' ab2c '), 'AB2C');
  assert.equal(normalizeCode('AB 2C'), 'AB2C');
  assert.equal(normalizeCode('AB1C'), null);   // 1 は使わない文字
  assert.equal(normalizeCode('ABC'), null);
  assert.equal(normalizeCode('ABCDE'), null);
  assert.equal(normalizeCode(null), null);
});

test('peerIdOf', () => {
  assert.equal(peerIdOf('AB2C'), 'command-battle-AB2C');
});

test('招待リンクの往復', () => {
  const url = inviteUrl('https://x.example/cb/', { room: 'AB2C', app: 'myapp', key: 'k/1+2' });
  assert.ok(url.startsWith('https://x.example/cb/#'));
  assert.deepEqual(parseInvite(url.slice(url.indexOf('#'))), { room: 'AB2C', app: 'myapp', key: 'k/1+2' });
  assert.deepEqual(parseInvite(url.slice(url.indexOf('#') + 1)), { room: 'AB2C', app: 'myapp', key: 'k/1+2' });
});

test('招待リンク: app/key 無し、壊れた部屋コード', () => {
  const url = inviteUrl('https://x.example/', { room: 'AB2C', app: '', key: '' });
  assert.equal(url, 'https://x.example/#room=AB2C');
  assert.deepEqual(parseInvite('#room=ab2c'), { room: 'AB2C', app: '', key: '' });
  assert.deepEqual(parseInvite('#room=zz'), { room: null, app: '', key: '' });
  assert.deepEqual(parseInvite(''), { room: null, app: '', key: '' });
});

test('validMessage: 正しい形', () => {
  const ok = [
    { t: 'hello', v: PROTOCOL, team: [F, F, F] },
    { t: 'start', state: { turn: 1 } },
    { t: 'result', turn: 1, result: { state: {}, events: [] } },
    { t: 'cmd', turn: 2, commands: {} },
    { t: 'draft', turn: 2, commands: { B0: { skill: 1, target: 'A0' } } },
    { t: 'ready', turn: 3 },
    { t: 'timer', turn: 3, ms: 60000 },
    { t: 'ping', at: 1 }, { t: 'pong', at: 1 },
    { t: 'bye' },
    { t: 'surrender' }, { t: 'surrender', loser: 'A' }, { t: 'surrender', loser: 'B' },
    { t: 'error', reason: 'version' },
  ];
  for (const m of ok) assert.equal(validMessage(m), true, JSON.stringify(m));
});

test('validMessage: 不正な形', () => {
  const ng = [
    { t: 'surrender', loser: 'C' },
    null, undefined, 'cmd', 42, [], {},
    { t: 'nope' },
    { t: 'cmd', turn: '1', commands: {} },
    { t: 'cmd', turn: 1, commands: null },
    { t: 'cmd', turn: 1, commands: [] },
    { t: 'hello', v: 1, team: [F, F] },
    { t: 'hello', v: 1, team: [F, F, { charId: 3, stats: {} }] },
    { t: 'hello', v: '1', team: [F, F, F] },
    { t: 'result', turn: 1, result: { state: {} } },
    { t: 'timer', turn: 1, ms: 'x' },
    { t: 'ping' },
    { t: 'error' },
  ];
  for (const m of ng) assert.equal(validMessage(m), false, JSON.stringify(m));
});

test('監督は省略または文字列', () => {
  assert.equal(PROTOCOL, 16);
  const hello = { t: 'hello', v: PROTOCOL, team: [F, F, F] };
  assert.ok(validMessage(hello));
  assert.ok(validMessage({ ...hello, manager: 'unknown' }));
  assert.ok(!validMessage({ ...hello, manager: 1 }));
});
