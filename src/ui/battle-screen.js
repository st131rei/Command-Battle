import { getUnit, skillsOf } from '../battle/state.js';
import { formatEvent } from './log.js';
import { portrait } from './portrait.js';
import {
  createPicker, currentUnit, skillOptions, chooseSkill, targetOptions, chooseTarget, back, isComplete, commandsOf,
} from './picker.js';

const STEP_MS = 600;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// バトル画面。state は表示の基準、picker は自分の選択。ログ再生中は入力しない
export function mountBattle(root, { state, mySide, onSubmit, onLeave }) {
  let shown = state;          // 表示中の状態(再生中はイベントで少しずつ書き換える)
  let picker = createPicker(state, mySide);
  let phase = 'pick';         // pick | wait | play | over
  let queue = [], timer = null, resolved = null;

  root.replaceChildren();
  const field = el('div', 'field');
  const mine = el('div', 'team'), log = el('div', 'log'), theirs = el('div', 'team');
  field.append(mine, log, theirs);
  const bar = el('div', 'bar-cmd');
  const status = el('div', 'status');
  const timerEl = el('div', 'timer', '1:00');
  const left = el('div', 'side-btns');
  left.append(timerEl);
  const skills = el('div', 'skills');
  const right = el('div', 'side-btns');
  const backBtn = el('button', null, '戻る');
  const skipBtn = el('button', null, '早送り');
  right.append(backBtn, skipBtn);
  bar.append(left, status, skills, right);
  root.append(field, bar);

  const cards = {};
  for (const u of state.units) {
    const card = el('div', 'unit' + (u.side === mySide ? '' : ' enemy'));
    const info = el('div', 'info');
    info.append(el('div', 'name', u.name + ' ' + u.rank), el('div', 'bar hp'), el('div', 'bar gauge'));
    info.children[1].append(el('i')); info.children[2].append(el('i'));
    card.append(portrait(u), info);
    card.addEventListener('click', () => onTapUnit(u.id));
    (u.side === mySide ? mine : theirs).append(card);
    cards[u.id] = card;
  }

  function drawUnits() {
    const cur = phase === 'pick' ? currentUnit(picker) : null;
    const targets = phase === 'pick' ? targetOptions(shown, picker) : [];
    for (const u of shown.units) {
      const c = cards[u.id];
      c.querySelector('.hp > i').style.width = `${(100 * u.hp) / u.stats.hp}%`;
      const g = c.querySelector('.gauge');
      g.firstChild.style.width = `${(100 * u.gauge) / u.gaugeMax}%`;
      g.classList.toggle('full', u.gauge >= u.gaugeMax);
      c.classList.toggle('down', !u.alive);
      c.classList.toggle('current', u.id === cur);
      c.classList.toggle('targetable', targets.includes(u.id));
    }
  }

  function drawBar() {
    skills.replaceChildren();
    const cur = phase === 'pick' ? currentUnit(picker) : null;
    if (cur) {
      const u = getUnit(shown, cur);
      for (const o of skillOptions(shown, picker)) {
        const b = el('button', o.index === 3 ? 'special' : null);
        b.append(el('span', null, o.name), el('small', null, o.index === 3 ? '必殺' : o.mp ? `MP ${o.mp}` : '—'));
        b.disabled = !o.enabled;
        if (picker.pendingSkill === o.index) b.style.outline = '2px solid #f2c94c';
        b.addEventListener('click', () => { picker = chooseSkill(shown, picker, o.index); afterPick(); });
        skills.append(b);
      }
      const n = picker.order.indexOf(cur) + 1;
      status.textContent = picker.pendingSkill === null
        ? `${n}/${picker.order.length}人目 ${u.name}`
        : `${n}/${picker.order.length}人目 対象をタップ`;
    } else {
      status.textContent = { wait: '相手を待っています…', play: '', over: '' }[phase] ?? '';
    }
    backBtn.disabled = phase !== 'pick' || (picker.index === 0 && picker.pendingSkill === null);
    skipBtn.hidden = phase !== 'play';
    backBtn.hidden = phase === 'play';
  }

  const draw = () => { drawUnits(); drawBar(); };

  function afterPick() {
    if (isComplete(picker)) { phase = 'wait'; draw(); onSubmit(commandsOf(picker)); }
    else draw();
  }

  function onTapUnit(id) {
    if (phase !== 'pick') return;
    picker = chooseTarget(shown, picker, id);
    afterPick();
  }
  backBtn.addEventListener('click', () => { if (phase === 'pick') { picker = back(picker); draw(); } });

  // イベント1件を表示に反映する
  function apply(e) {
    const line = formatEvent(e, shown, mySide);
    if (line) { const d = el('div', line.kind, line.text); log.append(d); log.scrollTop = log.scrollHeight; }
    const u = id => getUnit(shown, id);
    if (e.type === 'damage') { u(e.target).hp = e.hp; flash(e.target); }
    if (e.type === 'poison') { u(e.unit).hp = e.hp; flash(e.unit); }
    if (e.type === 'faint') u(e.unit).alive = false;
    if (e.type === 'trait' && e.hp != null) { u(e.unit).hp = e.hp; u(e.unit).alive = true; }
    if (e.type === 'gauge') u(e.unit).gauge = e.value;
  }
  function flash(id) { const c = cards[id]; c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); }

  function finishPlayback() {
    clearTimeout(timer); timer = null;
    while (queue.length) apply(queue.shift());
    shown = resolved.state;
    if (shown.winner) {
      phase = 'over';
      const r = el('div', 'result', shown.winner === 'draw' ? '引き分け' : shown.winner === mySide ? '勝利!' : '敗北…');
      const home = el('button', 'primary', 'ホームに戻る');
      home.addEventListener('click', () => onLeave());
      r.append(home);
      root.append(r);
    } else {
      phase = 'pick';
      picker = createPicker(shown, mySide);
      log.append(el('div', 'info', `— ターン ${shown.turn} —`));
      log.scrollTop = log.scrollHeight;
    }
    draw();
    onPlaybackEnd?.();
  }
  let onPlaybackEnd = null;
  skipBtn.addEventListener('click', () => { if (phase === 'play') finishPlayback(); });

  function step() {
    if (!queue.length) { finishPlayback(); return; }
    apply(queue.shift());
    drawUnits();
    timer = setTimeout(step, STEP_MS);
  }

  log.append(el('div', 'info', `— ターン ${state.turn} —`));
  draw();

  return {
    // ターンの結果を再生する。done は再生が終わったら呼ばれる
    showTurn(result, done) {
      resolved = result;
      onPlaybackEnd = done || null;
      shown = structuredClone(shown);
      queue = [...result.events];
      phase = 'play';
      timerEl.textContent = '';
      draw();
      step();
    },
    // 時間切れのときに使う、選びかけのコマンド
    currentCommands() { return phase === 'pick' ? commandsOf(picker) : {}; },
    setRemaining(ms) {
      const s = Math.ceil(ms / 1000);
      timerEl.textContent = phase === 'pick' || phase === 'wait' ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
    },
    destroy() { clearTimeout(timer); root.replaceChildren(); },
  };
}
