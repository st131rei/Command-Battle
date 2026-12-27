import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, h, click } from './fake-dom.js';
import { tapGuard, blockEarlyClicks } from '../src/ui/dom.js';

test('画面を出した直後の押しは、画面の中のどのボタンにも届かない。ポップアップには届く', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const doc = installDom(t);
  const back = h(doc, 'button', { class: 'back' }), card = h(doc, 'button', { id: 'btn-profile' });
  const tab = h(doc, 'button'), pop = h(doc, 'button');
  doc.body.append(h(doc, 'section', { class: 'screen' }, back, card), h(doc, 'nav', { id: 'tabbar' }, tab), h(doc, 'div', { class: 'n-modal' }, pop));
  const hits = [];
  for (const [name, b] of Object.entries({ back, card, tab, pop })) b.addEventListener('click', () => hits.push(name));
  const shown = tapGuard(350);
  blockEarlyClicks(doc, shown.held, '.screen, #tabbar, #topbar');
  shown.hold();
  for (const b of [back, card, tab, pop]) click(b);
  assert.deepEqual(hits, ['pop']);
  t.mock.timers.tick(350);
  for (const b of [back, card, tab]) click(b);
  assert.deepEqual(hits, ['pop', 'back', 'card', 'tab']);
});
