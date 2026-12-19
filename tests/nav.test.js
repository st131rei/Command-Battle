import test from 'node:test';
import assert from 'node:assert/strict';
import { createNav } from '../src/ui/nav.js';

function setup(canNavigate) {
  const calls = [], renders = [];
  const screens = {};
  for (const id of ['arena', 'event', 'shop', 'gacha', 'teams', 'menu', 'battle', 'lobby', 'data', 'deep', 'roster', 'account']) {
    screens[id] = { id, open(params) {
      calls.push(['open', id, params]);
      return {
        close: () => calls.push(['close', id]),
        refresh: id === 'event' ? save => calls.push(['refresh', save]) : undefined,
      };
    } };
  }
  const nav = createNav({ screens, canNavigate, render: ({ id }, state) => renders.push({ id, ...state }) });
  return { nav, calls, renders, screens };
}

test('同期停止で対戦を一度だけ閉じ、遅れて届いた遷移を遮断する', () => {
  let blocked = false;
  const { nav, calls } = setup(id => !blocked || id === 'account');
  nav.tab('arena');
  nav.go('battle');
  calls.length = 0;
  blocked = true;
  nav.tab('account');
  nav.go('lobby');
  nav.replace('battle');
  nav.tab('arena');
  nav.back();
  assert.deepEqual(calls, [['close','battle'], ['open','account',{}]]);
  assert.equal(nav.current().id, 'account');
});

test('ロビーから対戦に進み、再戦しても一度の戻るで元の画面へ', () => {
  const { nav, calls } = setup();
  nav.tab('arena');
  nav.go('lobby');
  nav.replace('battle');
  nav.replace('battle');
  nav.back();
  assert.equal(nav.current().id, 'arena');
  assert.deepEqual(calls.filter(([op]) => op === 'close'), [
    ['close','arena'], ['close','lobby'], ['close','battle'], ['close','battle'],
  ]);
  nav.go('event');
  nav.go('battle');
  nav.back();
  assert.equal(nav.current().id, 'event');
});

test('深層はメニュー開閉だけでは維持し、データ変更後は閉じたときに同じキャラで開き直す', () => {
  const { nav, calls, screens } = setup();
  const draw = screens.deep.open;
  screens.deep.open = params => {
    draw(params);
    return { refresh: save => save.roster[params.charId] ? draw(params) : nav.back() };
  };
  nav.tab('roster');
  nav.go('deep', { charId: 'a' });
  nav.go('menu');
  nav.back();
  nav.go('menu');
  nav.go('data');
  nav.saveChanged({ roster: { a: {} } });
  nav.back();
  assert.equal(calls.filter(([, id]) => id === 'deep').length, 1);
  nav.back();
  assert.deepEqual(calls.at(-1), ['open','deep',{ charId: 'a' }]);
  nav.saveChanged({ roster: {} });
  assert.equal(nav.current().id, 'roster');
});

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
