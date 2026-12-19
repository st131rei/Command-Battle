import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshHomeTeam, setTeamWarning } from '../src/ui/home-team.js';
import { focusableButtons } from '../src/ui/modal.js';

test('セーブ更新はホームの警告が解除されるまで編成を上書きしない', () => {
  const classes = new Set();
  const box = { classList: {
    toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
    contains: name => classes.has(name),
  } };
  const refresh = () => refreshHomeTeam(box, () => { box.textContent = '編成'; });
  setTeamWarning(box, '別のタブで対戦中です');
  refresh();
  assert.equal(box.textContent, '別のタブで対戦中です');
  setTeamWarning(box, '');
  refresh();
  assert.equal(box.textContent, '編成');
});

test('ガチャ確認のTab移動はキャンセルと引くボタンだけを対象にする', () => {
  const button = {
    tabIndex: 0, getClientRects: () => [{}],
    ownerDocument: { defaultView: { getComputedStyle: () => ({ visibility: 'visible' }) } },
  };
  const close = { ...button, getClientRects: () => [] };
  const cancel = { ...button, label: 'キャンセル' };
  const pull = { ...button, label: '引く' };
  assert.deepEqual(focusableButtons([close, cancel, { ...button, disabled: true }, pull]), [cancel, pull]);
});
