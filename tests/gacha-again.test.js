import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, h, click } from './fake-dom.js';
import { startReveal } from '../src/ui/gacha-reveal.js';

// ガチャの結果の重ね表示(index.html と同じ組み立て)
function stage(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = installDom(t);
  const again = h(doc, 'button', { id: 'gacha-again' });
  const ov = h(doc, 'div', { id: 'gacha-result-ov' },
    h(doc, 'button', { id: 'gacha-skip', hidden: true }),
    h(doc, 'div', { id: 'gacha-results' }),
    h(doc, 'div', { class: 'gr-foot' }, again));
  doc.body.append(h(doc, 'section', { id: 'gacha' }, ov));
  const results = Array.from({ length: 10 }, () => ({ kind: 'candy', count: 1 }));
  const plan = { cards: results.map(() => ({ tier: 'candy', gold: false })), pack: false };
  const reveal = onAgain => startReveal({
    box: doc.getElementById('gacha-results'), results, plan, audio: null,
    makeCard: () => doc.createElement('div'), onAgain, onDone() {},
  });
  return { doc, ov, again, reveal };
}

test('「もう一度引く」を押しても、次の演出は山札の場面から始まる(押した click で配り始めない)', t => {
  const { doc, ov, again, reveal } = stage(t);
  const deck = () => doc.getElementById('gacha-results').querySelector('.gr-deck');
  const pull = () => reveal(pull);
  pull();
  click(doc.getElementById('gacha-skip'));   // 1回目の結果まで飛ばす
  assert.equal(deck(), null);
  click(again);
  assert.ok(deck(), '2回目の山札が出る');
  assert.ok(!deck().classList.contains('dealing'), '山札はまだ配っていない');
  click(ov);   // 山札の場面でタップすれば、いつもどおり配る
  assert.ok(deck().classList.contains('dealing'));
});
