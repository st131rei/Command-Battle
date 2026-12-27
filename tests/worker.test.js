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
  assert.equal((await post({ text: 'a' }, env, 'https://other.test')).status, 403);
  assert.equal((await post({ text: 'a' }, env, '', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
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

test('Origin も Referer も無い送信(iPhone のホーム画面のアプリ)は通す', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response());
  assert.equal((await post({ text: 'a' }, env, '')).status, 204);
  assert.equal((await post({ text: 'a' }, env, '', { 'Sec-Fetch-Site': 'same-origin' })).status, 204);
});

test('GitHub Pages から開いた人の報告も受け、CORS の印を返す。ほかのサイトは断る', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response());
  const gh = 'https://st131rei.github.io';
  const pre = await worker.fetch(new Request(url, { method: 'OPTIONS', headers: { Origin: gh } }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), gh);
  assert.match(pre.headers.get('Access-Control-Allow-Headers'), /Content-Type/);
  const res = await post({ text: 'a' }, env, gh);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), gh);
  assert.equal((await worker.fetch(new Request(url, { method: 'OPTIONS', headers: { Origin: 'https://other.test' } }), env)).status, 405);
  assert.equal((await post({ text: 'a' }, env, '', { Referer: gh + '/Command-Battle/' })).status, 204);
});

test('認証ページは各環境の Firebase に中継し、転送応答をそのまま返す', async t => {
  const response = Response.redirect('https://example.com');
  const mock = t.mock.method(globalThis, 'fetch', async () => response);
  for (const [prefix, project] of [['command-battle', 'ursula-fight'], ['dev-command-battle', 'command-battle-dev']]) {
    const host = prefix + '.test.workers.dev';
    const path = '/__/auth/handler?state=a%2Bb';
    const req = new Request('https://' + host + path, {
      method: 'POST', headers: { Host: host, 'X-Test': 'abc' }, body: 'data',
    });
    assert.equal(await worker.fetch(req, env), response);
    const [sent, options] = mock.mock.calls.at(-1).arguments;
    assert.equal(sent.url, 'https://' + project + '.firebaseapp.com' + path);
    assert.equal(sent.method, 'POST');
    assert.equal(sent.headers.get('X-Test'), 'abc');
    assert.equal(sent.headers.has('host'), false);
    assert.equal(await sent.text(), 'data');
    assert.equal(options.redirect, 'manual');
  }
});

test('見直し: 同時に来た2つの報告で、CORS の印が入れ替わらない', async t => {
  let release;
  const gate = new Promise(r => { release = r; });
  t.mock.method(globalThis, 'fetch', async () => { await gate; return new Response(); });
  const a = post({ text: 'a' }, env, 'https://st131rei.github.io');
  const b = post({ text: 'b' }, env, origin);
  await new Promise(r => setTimeout(r, 10));
  release();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.headers.get('Access-Control-Allow-Origin'), 'https://st131rei.github.io');
  assert.equal(rb.headers.get('Access-Control-Allow-Origin'), null);
});
