import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, h, click } from './fake-dom.js';
import { createHomePopups } from '../src/ui/home-popups.js';
import { closeModals, hasModal, OPEN_GUARD_MS } from '../src/ui/modal.js';
import { loadSave } from '../src/game/save.js';
import { GIFTS } from '../src/data/gifts.js';

const NOW = Date.parse('2026-12-27T12:00:00+09:00');
function setup(t, { save = loadSave(null), canEdit = () => true } = {}) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: NOW });
  let alive = true;   // 前のテストの受け手(ポップアップが閉じたときの確かめ)が、片付けた後に動かないように
  t.after(() => { alive = false; closeModals(); });
  const doc = installDom(t);
  doc.body.append(h(doc, 'section', { id: 'home' }), h(doc, 'span', { id: 'gift-badge' }));
  const box = { save, writes: 0 };
  const home = createHomePopups({
    getSave: () => box.save, canEdit, drawWallet() {}, ready: () => alive, openInvite() {},
    setSave(next) { box.save = next; box.writes++; return { ok: true }; },
  });
  const titles = () => doc.body.children.filter(n => n.classList.contains('n-modal')).map(n => n.querySelector('.n-title').textContent);
  return { doc, box, home, titles };
}
const seenAll = () => ({ ...loadSave(null), giftsSeen: GIFTS.map(g => g.id) });
const top = doc => doc.body.children.filter(n => n.classList.contains('n-modal')).at(-1);

test('ログインボーナス: 受け取らずに閉じたら、次にホームを出したときにもう一度出す', t => {
  const { doc, home, titles } = setup(t, { save: seenAll() });
  home.check();
  assert.deepEqual(titles(), ['ログインボーナス']);
  click(top(doc));   // 出た直後のタップ(2回押しの2回目)では閉じない
  assert.equal(hasModal(), true);
  t.mock.timers.tick(OPEN_GUARD_MS);
  click(top(doc));
  assert.equal(hasModal(), false);
  home.check();
  assert.equal(hasModal(), false, '閉じたすぐ後には出し直さない');
  home.shown();
  assert.deepEqual(titles(), ['ログインボーナス']);
});

test('ログインボーナス: 受け取ったら、その日はもう出さない', t => {
  const { doc, box, home, titles } = setup(t, { save: seenAll() });
  home.check();
  top(doc).querySelector('.primary').click();
  assert.equal(hasModal(), false);
  assert.equal(box.save.loginBonus.count, 1);
  home.shown();
  assert.deepEqual(titles(), []);
});

test('ログインボーナス: 同期中などで受け取れないときは、押しても閉じない', t => {
  let editable = true;
  const { doc, box, home } = setup(t, { save: seenAll(), canEdit: () => editable });
  home.check();
  editable = false;
  top(doc).querySelector('.primary').click();
  assert.equal(hasModal(), true);
  assert.equal(box.writes, 0);
});

test('誕生日のお祝い: 画面を移って閉じても、ホームに戻ったら「プレゼントが届きました」を出す', t => {
  const { doc, home, titles } = setup(t);
  home.check();
  assert.equal(titles().length, 1);
  assert.notEqual(titles()[0], 'ログインボーナス');
  doc.getElementById('home').hidden = true;   // 画面を移った
  closeModals();
  home.check();
  assert.deepEqual(titles(), []);
  doc.getElementById('home').hidden = false;
  home.shown();
  assert.deepEqual(titles(), ['プレゼントが届きました']);
});
