import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, h } from './fake-dom.js';
import { loadSave, grantCharacter } from '../src/game/save.js';
import { openTeams } from '../src/ui/team-screen.js';
import { openTower } from '../src/ui/tower-screen.js';
import { openDeep } from '../src/ui/deep-screen.js';

const IDS = ['ogata-ssr', 'sugai-ssr', 'nakata-ssr', 'kazuma-ssr'];
const owned = () => IDS.reduce(grantCharacter, loadSave(null));
function holder(save) {
  const box = { save };
  return { box, getSave: () => box.save, setSave: next => { box.save = next; return { ok: true }; } };
}

test('チーム編成: 外でセーブが変わっても、選びかけの2人は残る', t => {
  const doc = installDom(t);
  for (const id of ['teams-tabs', 'teams-slots', 'teams-use', 'teams-msg', 'teams-pool']) doc.body.append(h(doc, 'div', { id }));
  const s = holder(owned());
  const view = openTeams({ ...s, audio: null });
  const pool = doc.getElementById('teams-pool');
  pool.children[0].click();
  pool.children[1].click();
  const picked = () => doc.getElementById('teams-slots').children.filter(b => b.classList.contains('filled') && !b.classList.contains('manager-slot')).length;
  assert.equal(picked(), 2);
  s.box.save = { ...s.box.save, stones: s.box.save.stones + 100 };   // 別のタブで保存された
  view.refresh(s.box.save);
  assert.equal(picked(), 2);
});

test('深層の塔: 外でセーブが変わったら、済みの印も新しいセーブで描き直す', t => {
  const doc = installDom(t);
  doc.body.append(h(doc, 'section', { id: 'tower' }));
  const s = holder(owned());
  const view = openTower({ ...s, onChallenge() {}, onTeams() {} });
  const list = doc.getElementById('tower').querySelector('.tower-list');
  assert.ok(!list.children[0].textContent.includes('済'));
  s.box.save = { ...s.box.save, tower: { best: 1, cleared: [1] } };
  view.refresh(s.box.save);
  assert.ok(list.children[0].textContent.includes('済'));
});

test('深層解放: 外でセーブが変わっても、選んでいたマスのまま', t => {
  const doc = installDom(t);
  doc.body.append(h(doc, 'section', { id: 'deep' }));
  const s = holder(owned());
  const view = openDeep({ ...s, audio: null, charId: IDS[0], onBack() {} });
  const tiles = () => doc.getElementById('deep').querySelectorAll('.dp-tile');
  tiles()[3].click();
  assert.ok(tiles()[3].classList.contains('sel'));
  s.box.save = { ...s.box.save, drops: 5 };
  view.refresh(s.box.save);
  assert.ok(tiles()[3].classList.contains('sel'));
});
