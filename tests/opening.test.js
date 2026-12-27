import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPENING_ORDER as order, CUT_MS, nextCut, createBootFlow, cutVideo } from '../src/ui/opening.js';

test('9人を3秒ずつ繰り返し、未読の絵を飛ばす', () => {
  assert.deepEqual(order, ['ogata', 'nakata', 'yamaguchi', 'usukura', 'kinpara', 'naoto', 'sugai', 'kazuma', 'matsumura']);
  assert.equal(CUT_MS, 3000);
  assert.equal(nextCut(order, new Set(order), 0), 1);
  assert.equal(nextCut(order, new Set(order), 8), 0);
  assert.equal(nextCut(order, new Set(['ogata', 'kazuma']), 0), 7);
  assert.equal(nextCut(order, new Set(['ogata']), 0), 0);
  assert.equal(nextCut(order, new Set(), 0), -1);
});

test('連打してもオープニングとホームに一度ずつ進む', () => {
  const calls = [];
  const flow = createBootFlow({ onOpen: () => calls.push(flow.phase()), onStart: () => calls.push(flow.phase()) });
  assert.equal(flow.phase(), 'title');
  flow.tap();
  assert.deepEqual(calls, ['opening']);
  flow.tap();
  flow.tap();
  assert.equal(flow.phase(), 'done');
  assert.deepEqual(calls, ['opening', 'done']);
});

test('動画のあるキャラは動画を、ほかは絵を使う', () => {
  assert.equal(cutVideo('ogata'), 'assets/video/opening/ogata.mp4');
  assert.equal(cutVideo('nakata'), null);
});

test('オープニングを止めたら、動画も止めて中身を外す', async t => {
  const { installDom } = await import('./fake-dom.js');
  const { mountOpening } = await import('../src/ui/opening.js');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = installDom(t);
  const root = doc.createElement('div');
  const op = mountOpening(root, { order: ['ogata'], cutMs: 3000 });
  doc.images[0].onload();   // 絵が読めたら最初の場面(おがたは動画)
  const video = root.querySelector('video');
  video.setAttribute('src', video.src);
  op.stop();
  assert.equal(video.paused, true);
  assert.equal(video.hasAttribute('src'), false);
  assert.equal(root.querySelector('video'), null);
});
