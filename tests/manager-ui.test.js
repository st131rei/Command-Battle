import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, h, click } from './fake-dom.js';
import { createBattle } from '../src/battle/state.js';
import { mountBattle } from '../src/ui/battle-screen.js';
import { buildTimeline } from '../src/ui/timeline.js';
import { mountTeamPick } from '../src/ui/team-pick.js';
import { drawTour } from '../src/ui/tournament-screen.js';
import { openRoster } from '../src/ui/roster-screen.js';
import { openTeams } from '../src/ui/team-screen.js';

test('編成ごとに所持担任を付け外し', t => {
  const d = installDom(t);
  const app = h(d, 'div', { id: 'app' });
  d.body.append(app);
  for (const key of ['tabs','slots','use','msg','pool']) app.append(h(d,'div',{ id: 'teams-' + key }));
  let save = { roster: {}, teachers: ['kamata'] };
  openTeams({ getSave: () => save, setSave: s => { save = s; return { ok: true }; } });
  click(app.querySelector('.manager-slot'));
  assert.equal(app.querySelectorAll('.manager-option').length, 2);
  click(app.querySelector('.manager-option'));
  assert.equal(save.managers[0], 'fukase');
  click(app.querySelectorAll('#teams-tabs button')[1]);
  assert.doesNotMatch(app.querySelector('.manager-slot').textContent, /ふかせ/);
  click(app.querySelectorAll('#teams-tabs button')[0]);
  click(app.querySelector('.manager-slot'));
  click(app.querySelector('.manager-remove'));
  assert.equal(save.managers[0], null);
});

const team = [{ charId: 'kinpara-sr', stats: { hp: 1000, mp: 100, atk: 100, def: 90, spd: 80, foc: 50 } }];
const battle = () => createBattle(team, team, { managers: { A: 'fujisaki', B: 'fukase' } });

test('担任の知らせは短い1コマ', () => {
  const beats = buildTimeline([{ type: 'manager', side: 'A', id: 'fujisaki', skill: '証明終了' }], battle(), 'A');
  assert.equal(beats.length, 1);
  assert.equal(beats[0].line.text, 'ふじさき先生の証明終了!');
  assert.ok(beats[0].ms <= 500);
});

for (const left of [0, 2]) test('担任スキル 残り' + left, t => {
  const root = installDom(t).body;
  const state = battle();
  state.managers.A.left = left;
  let sent;
  const screen = mountBattle(root, { state, mySide: 'A', onSubmit: c => { sent = c; } });
  t.after(() => screen.destroy());
  assert.match(root.querySelector('.manager-enemy img').src, /t-fukase.jpg/);
  const btn = root.querySelector('.manager-skill');
  assert.equal(btn.textContent, '担任スキル');
  assert.equal(btn.disabled, !left);
  if (!left) return;
  const enemy = root.querySelector('.enemy');
  click(btn);
  click(enemy);
  assert.deepEqual(screen.currentCommands().MA, { target: 'B0' });
  click(btn);
  assert.equal(screen.currentCommands().MA, undefined);
  click(btn);
  click(enemy);
  click(root.querySelector('.skill'));
  click(enemy);
  click(root.querySelector('.done'));
  assert.deepEqual(sent.MA, { target: 'B0' });
});

test('フレンド対戦は編成の担任から変更して決定', t => {
  const d = installDom(t);
  const app = h(d, 'div', { id: 'app' });
  d.body.append(app);
  const chars = ['kinpara-sr', 'yamaguchi-sr', 'nakata-ssr'];
  let chosen;
  mountTeamPick(app, { chars, initial: chars, manager: 'kamata', teachers: ['fukase', 'kamata'],
    onDecide: (...args) => { chosen = args; } });
  assert.match(app.querySelector('.manager-slot').textContent, /かまた先生/);
  click(app.querySelector('.manager-slot'));
  click(app.querySelector('.manager-option'));
  click(app.querySelector('.primary'));
  assert.deepEqual(chosen, [chars, 'fukase']);
});

test('大会では所持に関係なく6人を選べる', t => {
  const d = installDom(t);
  const app = h(d, 'div', { id: 'app' });
  d.body.append(app);
  let chosen;
  drawTour(app, { view: 'pick', uid: 'a', tour: { players: { a: 'A', b: 'B' } },
    matches: {}, pick: { ids: [], match: { a: 'a', b: 'b' } } }, { selectManager: id => { chosen = id; } });
  click(app.querySelector('.manager-slot'));
  const options = app.querySelectorAll('.manager-option');
  assert.equal(options.length, 6);
  click(options[0]);
  assert.equal(chosen, 'kamata');
});

test('B側は全体技を対象選択なしで予約し、長押しで詳細を読める', async t => {
  const d = installDom(t);
  const root = h(d, 'div', { id: 'app' });
  d.body.append(root);
  const screen = mountBattle(root, { state: battle(), mySide: 'B' });
  t.after(() => screen.destroy());
  const btn = root.querySelector('.manager-skill');
  click(btn);
  assert.deepEqual(screen.currentCommands().MB, { target: null });
  btn.dispatchEvent({ type: 'pointerdown' });
  await new Promise(resolve => setTimeout(resolve, 500));
  const detail = root.querySelector('.manager-box').textContent;
  assert.match(detail, /味方全員/);
  assert.match(detail, /最大HP ×1\.05/);
  assert.match(detail, /保健室/);
});

test('担任一覧は所持した先生だけ顔と名前を表示し詳細を開く', t => {
  const d = installDom(t);
  const app = h(d, 'div', { id: 'app' });
  d.body.append(app);
  app.append(h(d, 'div', { id: 'roster' }));
  openRoster({ getSave: () => ({ roster: {}, teachers: ['kamata'] }) });
  click(app.querySelector('#roster-managers'));
  const cards = app.querySelectorAll('.cs-card');
  assert.equal(cards.length, 6);
  assert.equal(cards.filter(b => b.disabled).length, 4);
  for (const b of cards) {
    if (b.disabled) {
      assert.equal(b.textContent, '？？？');
      assert.ok(b.querySelector('.manager-shadow'));
      assert.ok(!b.onclick);
    } else {
      assert.match(b.querySelector('img').src, /t-(fukase|kamata)\.jpg$/);
      click(b);
      assert.equal(app.querySelector('.cd-title').textContent, b.textContent);
      click(app.querySelector('.manager-box button'));
    }
  }
  click(app.querySelector('#roster-characters'));
  assert.ok(app.querySelector('#roster-managers'));
});
