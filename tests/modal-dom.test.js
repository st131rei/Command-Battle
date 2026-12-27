import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, click, key } from './fake-dom.js';
import { openModal, closeModals, hasModal, OPEN_GUARD_MS } from '../src/ui/modal.js';

function setup(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  t.after(() => closeModals());   // document を片付ける前に閉じる
  const doc = installDom(t);
  return doc;
}
const roots = doc => doc.body.children.filter(n => n.classList.contains('n-modal'));

test('開いた直後の背景と × の押しは無視し、少したてば閉じる', t => {
  const doc = setup(t);
  let closed = 0;
  openModal({ title: 'ログインボーナス', body: 'x', actions: [{ label: '受け取る', primary: true }], onClose: () => closed++ });
  const [root] = roots(doc);
  const x = root.querySelector('.n-iconbtn');
  click(root);
  click(x);
  assert.equal(hasModal(), true);
  t.mock.timers.tick(OPEN_GUARD_MS);
  click(root);
  assert.equal(hasModal(), false);
  assert.equal(closed, 1);
});

test('Esc はいちばん上のポップアップだけを閉じる', t => {
  const doc = setup(t);
  const closed = [];
  openModal({ title: '下', body: '', onClose: () => closed.push('下') });
  openModal({ title: '上', body: '', onClose: () => closed.push('上') });
  key(doc, 'Escape');
  assert.deepEqual(closed, ['上']);
  key(doc, 'Escape');
  assert.deepEqual(closed, ['上', '下']);
});

test('画面を移って closeModals で閉じたときも onClose が呼ばれる', t => {
  setup(t);
  const closed = [];
  openModal({ title: 'a', body: '', onClose: () => closed.push('a') });
  openModal({ title: 'b', body: '', onClose: () => closed.push('b') });
  closeModals();
  assert.equal(hasModal(), false);
  assert.deepEqual(closed, ['b', 'a']);
});

test('押せない主のボタンは、最初から押せないまま開く(フォーカスが当たらない)', t => {
  const doc = setup(t);
  const m = openModal({ title: '覚醒', body: '', actions: [{ label: '覚醒する', primary: true, disabled: true }, { label: 'キャンセル' }] });
  assert.equal(m.buttons[0].disabled, true);
  assert.notEqual(doc.activeElement, m.buttons[0]);
  assert.equal(doc.activeElement, m.buttons[1]);
});

test('覚醒のポップアップ: 覚醒石が足りないときは「覚醒する」にフォーカスを当てない', async t => {
  const doc = setup(t);
  const { openAwaken } = await import('../src/ui/grow-pop.js');
  const { loadSave, grantCharacter } = await import('../src/game/save.js');
  const save = grantCharacter(loadSave(null), 'ogata-ssr');
  openAwaken('ogata-ssr', { getSave: () => save, setSave: () => ({ ok: true }) });
  const go = doc.body.querySelector('.n-modal-foot .primary');
  assert.equal(go.disabled, true);
  assert.notEqual(doc.activeElement, go);
});
