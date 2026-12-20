import test from 'node:test';
import assert from 'node:assert/strict';
import { bindFeedback } from '../src/ui/screens/feedback.js';
import worker from '../worker.js';

function form(t, { uid = 'player', save, post }) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100000 });
  const input = { value: '  ' }, send = {}, msg = {};
  const kinds = ['bug', 'idea', 'other'].map(kind => ({
    dataset: { kind }, classList: { toggle() {} }, setAttribute() {},
  }));
  const details = () => ({ uid, name: 'なまえ', code: 'ABCDEFGH', errors: ['直近'] });
  bindFeedback({ input, send, msg, kinds, details, save, post });
  assert.equal(send.disabled, true);
  input.value = '  内容  ';
  input.oninput();
  return { input, send, msg, kinds };
}

test('Webhook 未設定の503でも記録できたら成功し、30秒後に再送できる', async t => {
  let saved, status;
  const { send, input, msg } = form(t, {
    save: async data => { saved = data; },
    post: async (path, options) => {
      const origin = 'https://game.test';
      const req = new Request(origin + path, options);
      req.headers.set('Origin', origin);
      const result = await worker.fetch(req, {});
      status = result.status;
      return result;
    },
  });
  const sending = send.onclick();
  assert.equal(send.disabled, true);
  await sending;
  assert.equal(status, 503);
  assert.deepEqual(saved, { uid: 'player', kind: 'bug', text: '内容', name: 'なまえ',
    code: 'ABCDEFGH', errors: ['直近'], at: 100000, screen: '', ua: '', version: '' });
  assert.equal(msg.textContent, '送りました。ありがとうございます');
  assert.equal(input.value, '');
  input.value = '次';
  input.oninput();
  t.mock.timers.tick(29999);
  assert.equal(send.disabled, true);
  t.mock.timers.tick(1);
  assert.equal(send.disabled, false);
});

test('uid がなくても Worker だけで送れる', async t => {
  let sent;
  const save = t.mock.fn();
  const { send, msg, kinds } = form(t, {
    uid: '', save, post: async (_, options) => {
      sent = JSON.parse(options.body);
      return new Response(null, { status: 204 });
    },
  });
  kinds[1].onclick();
  await send.onclick();
  assert.equal(sent.kind, 'idea');
  assert.equal(sent.uid, '');
  assert.equal(save.mock.callCount(), 0);
  assert.equal(msg.textContent, '送りました。ありがとうございます');
});

test('オフラインで両方失敗したら本文を残し、すぐに再試行できる', async t => {
  const offline = async () => { throw new Error('オフライン'); };
  const { send, input, msg } = form(t, { save: offline, post: offline });
  await send.onclick();
  assert.equal(input.value, '  内容  ');
  assert.equal(msg.textContent, '送れませんでした。電波を確かめてもう一度押してください');
  assert.equal(send.disabled, false);
  assert.equal(input.readOnly, false);
});

test('Firestore が保留されても Worker が成功していれば成功する', async t => {
  const { send, msg } = form(t, { save: () => new Promise(() => {}), post: async () => new Response() });
  const sending = send.onclick();
  await Promise.resolve();
  await Promise.resolve();
  t.mock.timers.tick(10000);
  await sending;
  assert.equal(msg.textContent, '送りました。ありがとうございます');
});

test('GitHub Pages で開いたときは Cloudflare の受け口に直接送る', async () => {
  const { feedbackUrl } = await import('../src/ui/screens/feedback.js');
  assert.equal(feedbackUrl('st131rei.github.io'), 'https://command-battle.zhongtianrei.workers.dev/api/feedback');
  assert.equal(feedbackUrl('command-battle.zhongtianrei.workers.dev'), '/api/feedback');
  assert.equal(feedbackUrl(''), '/api/feedback');
});
