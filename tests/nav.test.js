import test from 'node:test';
import assert from 'node:assert/strict';
import { createNav } from '../src/ui/nav.js';

function setup() {
  const calls = [], renders = [];
  const screens = {};
  for (const id of ['arena', 'event', 'shop', 'gacha', 'teams', 'menu']) {
    screens[id] = { id, open(params) {
      calls.push(['open', id, params]);
      return {
        close: () => calls.push(['close', id]),
        refresh: id === 'event' ? save => calls.push(['refresh', save]) : undefined,
      };
    } };
  }
  const nav = createNav({ screens, render: ({ id }, state) => renders.push({ id, ...state }) });
  return { nav, calls, renders };
}

test('履歴の底が選択タブ。差し替えて戻っても引数が残る', () => {
  const { nav, renders } = setup();
  nav.tab('arena');
  nav.back();
  nav.go('event', { n: 1 });
  nav.go('shop');
  nav.replace('teams');
  nav.back();
  assert.deepEqual(nav.current(), { id: 'event', params: { n: 1 } });
  nav.tab('gacha');
  nav.go('teams');
  nav.back();
  nav.back();
  assert.deepEqual(renders, [
    ['arena','arena',false], ['event','arena',true], ['shop','arena',true],
    ['teams','arena',true], ['event','arena',true], ['gacha','gacha',false],
    ['teams','gacha',true], ['gacha','gacha',false],
  ].map(([id, tab, canBack]) => ({ id, tab, canBack })));
});

test('更新は refresh 優先。開き直しと各遷移で一度ずつ閉じる', () => {
  const { nav, calls } = setup();
  nav.tab('arena');
  nav.go('event');
  nav.saveChanged(1);
  nav.replace('shop', { tab: 'exchange' });
  nav.saveChanged(2);
  nav.back();
  nav.tab('gacha');
  assert.deepEqual(calls, [
    ['open','arena',{}], ['close','arena'], ['open','event',{}], ['refresh',1],
    ['close','event'], ['open','shop',{ tab: 'exchange' }], ['close','shop'],
    ['open','shop',{ tab: 'exchange' }], ['close','shop'], ['open','arena',{}],
    ['close','arena'], ['open','gacha',{}],
  ]);
});

test('メニューの下は残し、戻った時だけ最新の内容を反映', () => {
  const { nav, calls } = setup();
  nav.tab('arena');
  nav.go('event');
  calls.length = 0;
  nav.go('menu');
  nav.back();
  assert.deepEqual(calls, [['open','menu',{}], ['close','menu']]);
  nav.go('menu');
  nav.saveChanged(1);
  nav.saveChanged(2);
  assert.ok(calls.every(([, id]) => id === 'menu'));
  nav.back();
  assert.deepEqual(calls.slice(-2), [['close','menu'], ['refresh',2]]);
  nav.go('menu');
  nav.tab('gacha');
  assert.deepEqual(calls.slice(-3), [['close','menu'], ['close','event'], ['open','gacha',{}]]);
});
