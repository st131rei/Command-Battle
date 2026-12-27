import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, h } from './fake-dom.js';
import { showCharDetail } from '../src/ui/char-detail.js';
import { loadSave, grantCharacter } from '../src/game/save.js';
import { grantCosmetic } from '../src/game/shop.js';

test('着せ替え: 同期中などで保存できなかったら、描き直さず下の画面にも知らせない', t => {
  const doc = installDom(t);
  doc.body.append(h(doc, 'div', { id: 'app' }));
  const save = grantCosmetic(grantCharacter(loadSave(null), 'ogata-ssr'), 'c-ogata-ssr-jockey');
  let changed = 0;
  showCharDetail('ogata-ssr', save.roster['ogata-ssr'], {
    wardrobe: { getSave: () => save, setSave: () => ({ ok: false }), onChange: () => changed++ },
  });
  const pick = () => doc.querySelectorAll('.cd-looks .cd-choice');
  const jockey = pick().find(b => b.textContent === '騎手の勝負服');
  jockey.click();
  assert.equal(changed, 0);
  assert.equal(jockey.isConnected, true, '描き直していない');
});

test('長押し: 長押しの後の click は止める。onLong が false を返したら click は届く', async t => {
  const { onLongPress } = await import('../src/ui/char-detail.js');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = installDom(t);
  const run = fire => {
    const node = doc.createElement('div');
    const hits = [];
    onLongPress(node, () => { hits.push('long'); return fire; }, { scroll: false });
    node.addEventListener('click', () => hits.push('click'));
    node.dispatchEvent({ type: 'pointerdown', clientX: 0, clientY: 0 });
    t.mock.timers.tick(450);
    node.dispatchEvent({ type: 'pointerup' });
    node.dispatchEvent({ type: 'click', detail: 1 });
    node.dispatchEvent({ type: 'click', detail: 1 });   // 次の押しは普通に届く
    return hits;
  };
  assert.deepEqual(run(undefined), ['long', 'click']);
  assert.deepEqual(run(false), ['long', 'click', 'click']);
});
