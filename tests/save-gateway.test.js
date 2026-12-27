import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSave, SAVE_KEY, SAVE_VERSION } from '../src/game/save.js';
import { createSaveGateway } from '../src/ui/save-gateway.js';

function setup({ blocked, full, stale } = {}) {
  let save = newSave();
  const next = { ...save, stones: save.stones + 1 };
  let data = JSON.stringify(stale ? { v: SAVE_VERSION + 1 } : next);
  const calls = [];
  const nav = { saveChanged(value, refresh) {
    assert.equal(value, save);
    calls.push(refresh ? 'refresh' : 'pending');
  } };
  const gateway = createSaveGateway({
    storage: {
      getItem: () => data,
      setItem(key, text) {
        calls.push('write');
        if (full) throw Error('quota');
        data = text;
      },
    },
    getSave: () => save, apply: value => { save = value; },
    canEdit: () => !blocked, drawWallet: () => calls.push('wallet'),
    send: (prev, value) => { assert.equal(value, save); calls.push('send'); },
    notify: nav.saveChanged, received: changed => calls.push(changed),
    warn: reason => calls.push(reason),
  });
  return { ...gateway, calls, next };
}

test('通常保存は送信予約後に書き、置換は表示中も更新する', () => {
  for (const refresh of [false, true]) {
    const g = setup();
    assert.deepEqual(g.setSave(g.next, refresh), { ok: true });
    assert.deepEqual(g.calls, ['wallet', 'send', 'write', refresh ? 'refresh' : 'pending']);
  }
});

test('同期中の受信は送り返さず、同じ内容では再通知しない', () => {
  const g = setup({ blocked: true });
  assert.deepEqual(g.replaceSave(g.next), { ok: true });
  g.replaceSave({ ...g.next });
  assert.deepEqual(g.calls, [true, 'write', 'wallet', 'refresh', false, 'write', 'wallet']);
});

test('他タブは対象キーだけ読み直し、書き戻さない', () => {
  const g = setup();
  g.onStorage({ key: 'cb-sync' });
  assert.deepEqual(g.calls, []);
  assert.deepEqual(g.onStorage({ key: SAVE_KEY }), { ok: true });
  assert.deepEqual(g.calls, ['wallet', 'refresh']);
});

test('編集拒否・新しい版・容量不足を区別し、メモリ変更時だけ通知する', () => {
  for (const [options, reason, calls] of [
    [{ blocked: true }, 'blocked', []],
    [{ stale: true }, 'stale', []],   // 新しい版で保存されていたら、変えず・送らない(欠けた形でクラウドを上書きしないように)
  ]) {
    const g = setup(options);
    assert.deepEqual(g.setSave(g.next), { ok: false, reason });
    assert.deepEqual(g.calls, [...calls, reason]);
  }
  // 端末に書けないだけなら変更は効いている(メモリとクラウド)。ok のまま warning を付ける
  const f = setup({ full: true });
  assert.deepEqual(f.setSave(f.next), { ok: true, warning: 'storage' });
  assert.deepEqual(f.calls, ['wallet', 'send', 'write', 'pending', 'storage']);
  const g = setup({ full: true });
  assert.deepEqual(g.replaceSave(g.next), { ok: true, warning: 'storage' });
  assert.deepEqual(g.calls, [true, 'write', 'wallet', 'refresh', 'storage']);
});

test('見直し: 新しい版のセーブ(v が大きい)をもとにした変更は、クラウドへ送らない', () => {
  const g = setup();
  const newer = { ...g.next, v: SAVE_VERSION + 1 };
  assert.deepEqual(g.setSave(newer), { ok: false, reason: 'stale' });
  assert.ok(!g.calls.includes('send'));
  assert.ok(!g.calls.includes('write'));
});
