import { el, amountEl } from './dom.js';
import { portrait } from './portrait.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { TOWER } from '../data/tower.js';
import { CHARACTERS } from '../data/characters.js';
import { activeTeam } from '../game/teams.js';
import { hardRule } from '../game/hard.js';
import { powerOfStats } from '../game/power.js';
import { buildTowerTeam, canChallenge, floorOf, towerProblem } from '../game/tower.js';

export function towerSelection(save, n = Math.min(TOWER.floors, (save.tower?.best ?? 0) + 1)) {
  const problem = towerProblem(save, n, activeTeam(save));
  return { n, problem, disabled: !!problem };
}

// grow があれば長押しで詳細(その場で育てられる。自分の編成だけ。2026-12-18)
function faces(ids, grow = null) {
  const row = el('div', 'practice-team tower-faces');
  for (const charId of ids) {
    const p = portrait({ ...CHARACTERS[charId], charId }, 'bust');
    if (grow) onLongPress(p, () => showCharDetail(charId, grow.getSave().roster[charId], { grow }));
    row.append(p);
  }
  return row;
}

export function openTower({ getSave, setSave = null, audio = null, onChallenge, onTeams }) {
  const list = el('div', 'tower-list');
  const detail = el('div', 'tower-detail');
  document.getElementById('tower').replaceChildren(list, detail);
  const cleared = n => getSave().tower?.cleared.includes(n);
  // 長押しで育てたら、今の階を描き直す(戦闘力の縛りの判定が変わるので)
  let cur = 0;
  const grow = setSave ? { getSave, setSave, audio, onChange: () => select(cur) } : null;
  function select(n) {
    cur = n;
    const save = getSave();
    const { problem, disabled } = towerSelection(save, n);
    const { boss, rule, reward } = floorOf(n);
    const enemy = buildTowerTeam(n);
    const power = enemy.reduce((sum, f) => sum + powerOfStats(f.charId, f.stats, f.deep), 0);
    const foe = el('div', 'tower-side');
    foe.append(el('b', 'n-tag', n + '階' + (boss ? ' ボス' : '') + '　戦闘力 ' + power),
      faces(enemy.map(f => f.charId)), el('span', null, rule ? hardRule(rule).name : '縛りなし'),
      amountEl('small', null, cleared(n) ? '練習（報酬なし）' : `初勝利　深層の雫 +${reward.drops}・星片 +${reward.stones}`));
    const mine = el('div', 'tower-side');
    const edit = el('button', 'n-btn', '編成を変える');
    edit.onclick = onTeams;
    const fight = el('button', 'n-btn primary p-start', '挑む');
    fight.disabled = disabled;
    fight.onclick = () => onChallenge(n);
    mine.append(el('b', 'n-tag cyan', '使う編成'), faces(activeTeam(save) || [], grow),
      el('small', 'tower-warning', problem), edit, fight);
    detail.replaceChildren(foe, mine);
    Array.from(list.children).forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === n)));
  }
  for (let n = 1; n <= TOWER.floors; n++) {
    const b = el('button', 'n-btn');
    b.onclick = () => select(n);
    list.append(b);
  }
  function drawFloors() {
    Array.from(list.children).forEach((b, i) => {
      const n = i + 1;
      b.textContent = n + '階' + (cleared(n) ? ' 済' : floorOf(n).boss ? ' ボス' : '');
      b.disabled = !canChallenge(getSave(), n);
    });
  }
  drawFloors();
  const { n } = towerSelection(getSave());
  select(n);
  list.scrollTop = list.children[n - 1].offsetTop - list.clientHeight / 2;
  // 外でセーブが変わったら、選んでいる階のまま描き直す
  return { refresh() { drawFloors(); select(cur); } };
}
