import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const origin = 'https://game.test';
const url = origin + '/api/feedback';
const env = { DISCORD_WEBHOOK: 'secret' };
function post(data, config = env, from = origin, extra = {}) {
  return worker.fetch(new Request(url, {
    method: 'POST', headers: { ...(from ? { Origin: from } : {}), ...extra },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  }), config);
}

test('静的ファイルはそのまま渡す', async () => {
  const req = new Request(origin);
  assert.equal(await worker.fetch(req, { ASSETS: { fetch: r => r } }), req);
});

test('メソッド、送信元、JSON、本文、バイト数を確認する', async () => {
  assert.equal((await worker.fetch(new Request(url), env)).status, 405);
  for (const from of ['', 'https://other.test']) {
    assert.equal((await post({ text: 'a' }, env, from)).status, 403);
  }
  for (const data of ['{', 'null', { text: 1 }, { text: '  ' },
    { text: 'a'.repeat(1001) }, { text: 'a', ua: 'あ'.repeat(2800) }]) {
    assert.equal((await post(data)).status, 400);
  }
  assert.equal((await post({ text: 'a' }, {})).status, 503);
});

test('長い報告でも本文を残して1990文字以内に収め、メンションを無効にする', async t => {
  const text = '文'.repeat(1000);
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response());
  assert.equal((await post({ kind: 'bug', name: '@everyone', text,
    errors: Array(5).fill('@everyone' + 'え'.repeat(290)) })).status, 204);
  const [target, options] = mock.mock.calls[0].arguments;
  assert.equal(target, env.DISCORD_WEBHOOK);
  assert.equal(options.method, 'POST');
  const body = JSON.parse(options.body);
  assert.ok(body.content.startsWith('【不具合】@everyone'));
  assert.ok(body.content.includes(text));
  assert.ok(body.content.length <= 1990);
  assert.deepEqual(body.allowed_mentions.parse, []);
});

test('Discordのエラーは502', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 500 }));
  assert.equal((await post({ text: 'a' })).status, 502);
});

test('Origin が無いブラウザ(iPhone など)は Referer で同じサイトか確かめる', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response());
  assert.equal((await post({ text: 'a' }, env, '', { Referer: origin + '/index.html' })).status, 204);
  assert.equal((await post({ text: 'a' }, env, '', { Referer: 'https://other.test/' })).status, 403);
  assert.equal((await post({ text: 'a' }, env, '', { Referer: 'not a url' })).status, 403);
  assert.equal((await post({ text: 'a' }, env, 'https://other.test', { Referer: origin + '/' })).status, 403);
});
