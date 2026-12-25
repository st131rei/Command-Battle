import { powerOfStats } from '../game/power.js';
import { detailTabs } from './char-detail.js';
import { getUnit, skillsOf } from '../battle/state.js';
import { voiceOf } from '../data/characters.js';
import { smallActive } from '../battle/commands.js';
import { dogId, dogOwner } from '../battle/dog.js';
import { buildTimeline, iconsOf, iconPage, scheduleBeat } from './timeline.js';
import { portrait } from './portrait.js';
import { BALANCE } from '../data/balance.js';
import { skillSummary, describeSkill, comboText, traitInfo, statLines } from './describe.js';
import {
  setDelay, parcelSkillOf, delayOf, createPicker, currentUnit, skillOptions, chooseSkill, targetOptions, suggestedTarget, tapUnit, toggleAnchor, toggleStage, isSecondStage, isComplete, commandsOf,
} from './picker.js';
import { createClock, createScope } from './fx/core.js';
import { createFxCanvas } from './fx/canvas.js';
import { QUALITY } from './fx/presets.js';
import { playBeatFx } from './fx/beat.js';
import { el, amountEl } from './dom.js';

const LONG_PRESS_MS = 450;
const fmtTime = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const restart = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };

// バトル画面。shown は表示の基準、picker は自分の選択。
// 再生中(play)は、canSkip(練習)ならタップで今のキャラの行動を飛ばす。オンライン対戦は飛ばさない
export function mountBattle(root, { state, mySide, onSubmit, onLeave, audio = null, settings = { speed: 1, muted: false }, onSettings = () => {}, canSkip = true, canSpeed = true, resultNote = () => '', onSurrender = null, surrenderText = '降参しますか？ 負けになります', leaveLabel = 'もどる', onRetry = null, retryLabel = 'もう一度戦う' }) {
  let shown = state;
  let picker = createPicker(state, mySide);
  let phase = 'pick';               // pick | wait | play | over
  let beats = [], cancelBeat = null, resolved = null, onPlaybackEnd = null;
  let detail = null;                // 開いている長押しの詳細 { ov, id, scroll }。進行に合わせて中身を描き直す
  let afterLong = false;            // 長押しが成立した後、次に指を置くまでの click では再生を飛ばさない
  let opts = { ...settings, ...(canSpeed ? {} : { speed: 1 }) };   // オンライン対戦は等倍だけ
  let heroId = null, heroEnemy = false;
  let lastSelect = null;
  const history = [];

  root.replaceChildren();
  // ---- 骨組み ----
  const top = el('div', 'top');
  const turnEl = el('div', 'turn'), timerEl = el('div', 'timer');
  const speedBtn = el('button', 'chip'), logBtn = el('button', 'chip', 'ログ'), muteBtn = el('button', 'chip');
  const giveUpBtn = el('button', 'chip give-up', '降参');
  const chips = el('div', 'chips');
  chips.append(...(canSpeed ? [speedBtn] : []), logBtn, muteBtn);
  if (onSurrender) chips.append(giveUpBtn);
  top.append(turnEl, timerEl, chips);

  const enemies = el('div', 'enemies' + (state.units.filter(u => u.side !== mySide).length === 1 ? ' solo' : '')), allies = el('div', 'allies');   // 相手が1体(強敵)なら大きく
  const lineEl = el('div', 'line');
  const hero = el('div', 'hero'), heroPic = el('div', 'hero-pic'), heroName = el('div', 'hero-name');
  hero.append(heroPic, heroName);
  const skills = el('div', 'skills');
  const doneBtn = el('button', 'done', '選択完了');
  // 選択完了の左: 特性アンカーの「最後に動く」切り替え / 特性スモールの「1回目・2回目」の表示
  const traitBtn = el('button', 'trait-ctl');
  const fxLayer = el('div', 'fx-layer');
  const delays = el('div', 'post-delay');
  root.append(delays, hero, enemies, allies, lineEl, top, skills, traitBtn, doneBtn, fxLayer);

  // ---- キャラの札 ----
  const cards = {};
  for (const u of state.units) {
    const mine = u.side === mySide;
    const card = el('div', 'unit ' + (mine ? 'ally' : 'enemy'));
    const info = el('div', 'info');
    // 右の列: 名前と Lv / 選んだ技(相手は空。相手の選択は出さない) / HP / MP / 必殺ゲージ。状態マークは札の上に丸で並べる
    const nm = el('div', 'nm');
    nm.append(el('span', null, u.name), el('small', null, `Lv${u.level ?? 1}`));
    info.append(nm, el('div', 'pick' + (mine ? '' : ' none')), el('div', 'num hp-num'), el('div', 'bar hp'), el('div', 'num mp-num'), el('div', 'bar mp'), el('div', 'bar gauge'));
    for (const b of info.querySelectorAll('.bar')) b.append(el('i'));
    card.append(el('div', 'parcels'), portrait(u, 'face'), info, el('div', 'icons'));
    if (u.dog) {
      const dog = el('button', 'allen', '🐕 アレン');
      dog.append(el('i'));
      dog.addEventListener('pointerdown', e => e.stopPropagation());
      dog.addEventListener('click', e => { e.stopPropagation(); onTap(dogId(u)); });
      card.append(dog);
    }
    bindPress(card, () => onTap(u.id), () => showDetail(u.id));
    (mine ? allies : enemies).append(card);
    cards[u.id] = card;
  }

  let destroyed = false;
  // 長押しで詳細。長押しの後の click は捨てる
  function bindPress(node, onClick, onLong) {
    let t = null, long = false, x0 = 0, y0 = 0;
    const clear = () => { clearTimeout(t); t = null; };
    node.addEventListener('pointerdown', e => {
      long = false; clear(); x0 = e.clientX; y0 = e.clientY;
      const wasOver = phase === 'over';
      // 押している間に決着した・画面を片付けたときは出さない(決着の後に押し始めたなら出す)
      t = setTimeout(() => { if (destroyed || (phase === 'over' && !wasOver)) return; long = true; afterLong = true; onLong(); }, LONG_PRESS_MS);
    });
    node.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) clear(); });   // 指がずれたら長押しにしない
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(ev, clear);
    node.addEventListener('contextmenu', e => e.preventDefault());
    node.addEventListener('click', () => { if (long) { long = false; return; } onClick(); });
  }

  // ---- 描画 ----
  const unitName = id => dogOwner(shown, id) ? 'アレン' : getUnit(shown, id)?.name ?? '?';

  function drawUnits() {
    const cur = phase === 'pick' ? currentUnit(picker) : null;
    const targets = phase === 'pick' ? targetOptions(shown, picker) : [];
    const suggested = phase === 'pick' ? suggestedTarget(shown, picker) : null;
    const beckon = !!cur && !!parcelSkillOf(shown, picker, cur);   // 時間指定便: ターン数のあとに敵を選ぶとわかるよう、選べる札を光らせる
    for (const u of shown.units) {
      const c = cards[u.id];
      if (u.dog) {
        const dog = c.querySelector('.allen');
        dog.disabled = !targets.includes(dogId(u));
        dog.classList.toggle('fallen', !u.dog.alive);
        dog.querySelector('i').style.transform = `scaleX(${u.dog.hp / u.dog.max})`;
        dog.title = `アレン HP ${u.dog.hp}/${u.dog.max}`;
        if (u.rage && !c.classList.contains('rage')) {
          c.classList.add('rage');
          c.querySelector('.portrait').replaceWith(portrait(u, 'face'));
          if (heroId === u.id) heroPic.replaceChildren(portrait(u, 'bust'));
        }
      }
      c.querySelector('.parcels').textContent = u.alive ? (shown.parcels ?? [])
        .filter(p => p.to === u.id).map(p => '📦' + (p.due - shown.turn)).join(' ') : '';
      const w = (v, max) => `${Math.max(0, Math.min(100, (100 * v) / max))}%`;
      c.querySelector('.hp-num').textContent = `HP ${u.hp}/${u.stats.hp}`;
      c.querySelector('.hp > i:not(.trail)').style.transform = `scaleX(${u.hp / u.stats.hp})`;
      c.querySelector('.mp-num').textContent = `MP ${u.mp}/${u.stats.mp}`;
      c.querySelector('.mp > i').style.width = w(u.mp, u.stats.mp);
      const g = c.querySelector('.gauge');
      g.firstChild.style.width = w(u.gauge, u.gaugeMax);
      g.classList.toggle('full', u.gauge >= u.gaugeMax);
      if (u.side === mySide) {
        const pk = picker.picks[u.id];
        const pickEl = c.querySelector('.pick');
        if (!u.alive) pickEl.textContent = '戦闘不能';
        else if (pk) {
          const one = x => { const sk = skillsOf(u)[x.skill]; return x.target ? `${sk.name} → ${unitName(x.target)}${x.delay ? ` ${x.delay}ターン後` : ''}` : sk.name; };
          pickEl.textContent = (picker.anchors?.[u.id] ? '[最後] ' : '') + one(pk) + (pk.second ? ` / ${one(pk.second)}` : '');
        } else pickEl.textContent = '未選択';
        pickEl.classList.toggle('empty', !pk);
      }
      drawIcons(c, u);
      c.classList.toggle('down', !u.alive);
      c.classList.toggle('current', u.id === cur);
      c.classList.toggle('targetable', targets.includes(u.id));
      c.classList.toggle('suggested', u.id === suggested);
      c.classList.toggle('beckon', beckon && targets.includes(u.id));   // 前回の対象・ただ1人の候補
    }
    if (detail) fillDetail();
  }

  // 状態マークは1行だけ。入りきらない分は「+N」にまとめる(HP・MP が隠れないように。全部は長押しの詳細で見られる)
  // 状態マーク: 丸を4つまで。多いときは2秒ごとに次の4つへ(中身が変わったときだけ描き直す)
  let iconTick = 0;
  function drawIcons(card, u) {
    const box = card.querySelector('.icons'), all = iconsOf(u), list = iconPage(all, iconTick);
    const key = JSON.stringify(list) + (all.length > list.length ? `/${all.length}` : '');
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.replaceChildren(...list.map(ic => {
      const c = el('span', 'ic ' + ic.cls);
      c.append(el('b', null, ic.label));
      if (ic.arrow) c.append(el('i', null, ic.arrow));
      if (ic.sub !== '') c.append(el('em', null, String(ic.sub)));
      return c;
    }));
    box.classList.toggle('paged', all.length > list.length);
  }
  const iconTimer = setInterval(() => {
    iconTick++;
    for (const u of shown.units) if (iconsOf(u).length > 4) drawIcons(cards[u.id], u);
  }, 2000);

  function setHero(id, enemy = false) {
    if (id === heroId && enemy === heroEnemy) return;
    heroId = id; heroEnemy = enemy;
    heroPic.replaceChildren();
    if (!id) { heroName.textContent = ''; return; }
    const u = getUnit(shown, id);
    heroPic.append(portrait(u, 'bust'));
    heroName.replaceChildren(el('span', null, u.name), el('small', null, u.rank));
    if (enemy) heroName.prepend(el('em', null, '相手'));
    hero.classList.toggle('enemy', enemy);
  }

  function drawControls() {
    { const last = shown.lastTurn ?? BALANCE.lastTurn; turnEl.textContent = `TURN ${Math.min(shown.turn, last)}/${last}`; }   // 20ターンで判定(強敵戦は短い)
    turnEl.classList.toggle("sudden", shown.turn >= BALANCE.suddenStart);
    speedBtn.textContent = opts.speed === 2 ? '×2' : '×1';
    muteBtn.textContent = opts.muted ? '音 OFF' : '音 ON';
    skills.replaceChildren();
    const cur = phase === 'pick' ? currentUnit(picker) : null;
    if (cur) {
      setHero(cur);
      const u = getUnit(shown, cur);
      for (const o of skillOptions(shown, picker)) {
        const sp = o.index === 3;
        const b = el('button', 'skill' + (sp ? ' sp' : ''));
        const cost = sp ? (o.enabled ? 'MAX' : `${u.gauge}/${u.gaugeMax}`) : o.mp ? String(o.mp) : '—';
        const txt = el('span', 'txt');
        // 対象のない技は1回目のタップで「選んだ」状態になり、もう一度タップで決定
        const armed = picker.pendingSkill === o.index && !targetOptions(shown, picker).length;
        txt.append(el('span', 'nm', (sp ? '必殺 ' : '') + o.name), el('span', 'sub' + (armed ? ' again' : ''), armed ? 'もう一度タップで決定' : skillSummary(skillsOf(u)[o.index])));
        b.append(txt, el('span', 'cost', cost));
        b.disabled = !o.enabled;
        const slot = isSecondStage(picker) ? picker.picks[cur]?.second : picker.picks[cur];
        b.classList.toggle('sel', picker.pendingSkill === o.index || (picker.pendingSkill === null && slot?.skill === o.index));
        b.addEventListener('click', () => { audio?.playSe('se-tap'); picker = chooseSkill(shown, picker, o.index); draw(); });
        skills.append(b);
      }
      setLine('', 'hint');
      if (lastSelect !== cur) { lastSelect = cur; audio?.playVoice(voiceOf(u), u.rage ? 'rage-select' : 'select'); }
    } else if (phase === 'pick' || phase === 'wait') {
      lastSelect = null;
      setLine(phase === 'wait' ? '相手を待っています…' : '', 'hint');
    }
    skills.hidden = phase !== 'pick' || !cur;
    const cu = cur ? getUnit(shown, cur) : null;
    const delay = cur ? delayOf(picker, cur) : 2;
    delays.hidden = phase !== 'pick' || !cur || !parcelSkillOf(shown, picker, cur);
    delays.replaceChildren();
    if (!delays.hidden) {
      delays.append('到着');
      for (const n of [1, 2, 3]) {
        const btn = el('button', n === delay ? 'on' : '', String(n));
        btn.onclick = () => {
          picker = setDelay(shown, picker, cur, n);
          draw();
        };
        delays.append(btn);
      }
      delays.append('ターン後');
    }
    traitBtn.hidden = !cu || !(cu.trait2 === 'anchor' || smallActive(cu));
    if (cu?.trait2 === 'anchor') {
      const on = !!picker.anchors?.[cur];
      traitBtn.textContent = on ? '最後に動く: ON' : '最後に動く: OFF';
      traitBtn.className = 'trait-ctl anchor' + (on ? ' on' : '');
      traitBtn.disabled = false;
    } else if (cu && smallActive(cu)) {
      // タップで1回目と2回目を切り替える(1回目を決めてから)
      traitBtn.textContent = isSecondStage(picker) ? '2回目の技 ⇄' : picker.picks[cur] ? '1回目の技 ⇄' : '1回目の技';
      traitBtn.className = 'trait-ctl small' + (isSecondStage(picker) ? ' on' : '');
      traitBtn.disabled = !picker.picks[cur];
    }
    doneBtn.hidden = !(phase === 'pick' || phase === 'wait');
    doneBtn.disabled = phase !== 'pick' || !isComplete(shown, picker);
    doneBtn.textContent = phase === 'wait' ? '待機中…' : '選択完了';
    root.classList.toggle('playing', phase === 'play');
    giveUpBtn.hidden = phase === 'over';
  }

  const draw = () => { drawUnits(); drawControls(); };

  // 空の文字なら何も出さない
  function setLine(text, kind) {
    if (!text) { lineEl.replaceChildren(); return; }
    lineEl.replaceChildren(el('span', kind, text));
    restart(lineEl, 'pop');
  }

  // ---- 操作 ----
  function onTap(id) {
    if (phase !== 'pick') return;
    const before = picker;
    picker = tapUnit(shown, picker, id);
    if (picker !== before) { audio?.playSe('se-tap'); draw(); }
  }
  traitBtn.addEventListener('click', () => {
    const cur = phase === 'pick' ? currentUnit(picker) : null;
    if (!cur) return;
    audio?.playSe('se-tap');
    picker = toggleStage(shown, toggleAnchor(shown, picker, cur));
    draw();
  });
  doneBtn.addEventListener('click', () => {
    if (phase !== 'pick' || !isComplete(shown, picker)) return;
    audio?.playSe('se-decide');
    phase = 'wait';
    draw();
    onSubmit(commandsOf(picker));
  });
  speedBtn.addEventListener('click', e => { e.stopPropagation(); opts = { ...opts, speed: opts.speed === 2 ? 1 : 2 }; clock.setSpeed(opts.speed); onSettings(opts); drawControls(); });
  muteBtn.addEventListener('click', e => { e.stopPropagation(); opts = { ...opts, muted: !opts.muted }; onSettings(opts); drawControls(); });
  logBtn.addEventListener('click', e => {
    e.stopPropagation();
    const ov = overlay('history');
    const list = el('div', 'history-list');
    for (const h of history) list.append(el('div', h.kind, h.text));
    ov.append(list);
    list.scrollTop = list.scrollHeight;
  });

  // 降参: 確かめてから。決着は呼んだ側が endMatch で知らせる
  giveUpBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (phase === 'over' || (phase === 'play' && resolved?.state.winner)) return;   // もう決着している
    const ov = overlay('confirm');
    const box = el('div', 'confirm-box');
    box.addEventListener('click', ev => ev.stopPropagation());
    const yes = el('button', 'primary danger', '降参する'), no = el('button', null, 'やめる');
    yes.addEventListener('click', ev => { ev.stopPropagation(); closeOverlay(ov); if (phase !== 'over') onSurrender(); });
    no.addEventListener('click', ev => { ev.stopPropagation(); closeOverlay(ov); });
    const row = el('div', 'confirm-row'); row.append(no, yes);
    box.append(el('div', 'confirm-text', surrenderText), row);
    ov.append(box);
  });

  // 重ねて出す画面。開いてもバトルの進行(再生・時間)は止めない
  function overlay(cls) {
    const ov = el('div', 'overlay ' + cls);
    ov.addEventListener('click', e => { e.stopPropagation(); closeOverlay(ov); });
    ov.addEventListener('pointerdown', e => e.stopPropagation());
    root.append(ov);
    return ov;
  }
  function closeOverlay(ov) {
    ov.remove();
    if (detail?.ov === ov) detail = null;
  }

  // 長押し: キャラクター状況(敵味方どちらも。相手の選んだ技は出さない)
  function showDetail(id) {
    if (detail) closeOverlay(detail.ov);
    const ov = overlay('detail');
    const box = el('div', 'detail-box');
    box.addEventListener('click', e => e.stopPropagation());
    const scroll = el('div', 'd-scroll');
    const close = el('button', 'd-close', '閉じる');
    close.addEventListener('click', e => { e.stopPropagation(); closeOverlay(ov); });
    const spec = el('div', 'd-scroll');
    const tabs = detailTabs(getUnit(shown, id).charId, scroll, spec, open => {
      if (!open && detail?.ov === ov) fillDetail();
    });
    box.append(el('div', 'd-caption', 'キャラクター状況'), tabs, scroll, spec, close);
    ov.append(box);
    detail = { ov, id, scroll, dogView: false };
    fillDetail();
  }

  // 詳細の中身(再生が進むたびに今の状態で描き直す。読んでいる位置は保つ)
  function fillDetail() {
    if (!detail || !detail.ov.isConnected) { detail = null; return; }
    const { id, scroll, dogView } = detail;
    if (scroll.hidden) return;
    const u = getUnit(shown, id);
    // 変わったときだけ描き直す(スクロール中に絵がちらつかないように)
    const key = JSON.stringify([dogView, u.hp, u.mp, u.gauge, u.alive, u.mods, u.dots, u.healBlock, u.guarding, u.countering, u.traitUsed, u.caffeine, u.addicted, u.marks, u.dog, u.stay, u.rage]);
    if (key === detail.key) return;
    detail.key = key;
    const bar = (label, cls, v, max) => {
      const row = el('div', 'd-bar');
      const b = el('div', 'bar ' + cls); const i = el('i'); i.style.width = `${Math.max(0, Math.min(100, (100 * v) / max))}%`; b.append(i);
      row.append(el('span', 'k', label), b, el('span', 'v', `${v}/${max}`));
      return row;
    };
    const head = el('div', 'd-head');
    const who = el('div', 'd-who');
    const nm = el('div', 'd-name');
    if (u.side !== mySide) nm.append(el('em', null, '相手'));
    nm.append(el('span', null, u.name), el('small', null, `${u.rank}  Lv${u.level ?? 1}  戦闘力 ${powerOfStats(u.charId, u.stats, u.deep)}`));
    who.append(nm, bar('HP', 'hp', u.hp, u.stats.hp), bar('MP', 'mp', u.mp, u.stats.mp), bar('必殺', 'gauge' + (u.gauge >= u.gaugeMax ? ' full' : ''), u.gauge, u.gaugeMax));
    // アレンの持ち主: ▶ でアレンのページに切り替える(2026-12-25 ユーザー指示)
    const flip = u.dog && el('button', 'd-flip', dogView ? '◀ ' + u.name : 'アレン ▶');
    if (flip) flip.addEventListener('click', e => { e.stopPropagation(); detail.dogView = !detail.dogView; fillDetail(); });
    if (u.dog && dogView) {
      const keep = scroll.scrollTop;
      scroll.replaceChildren(...allenDetail(u, bar, flip));
      scroll.scrollTop = keep;
      return;
    }
    head.append(portrait(u, 'face'), who);
    if (flip) head.append(flip);

    const sec = (title, ...rows) => { const d = el('div', 'd-sec'); d.append(el('div', 'd-title', title), ...rows); return d; };
    const stats = el('div', 'd-stats');
    for (const l of statLines(u)) {
      const row = el('div', 'd-stat' + (l.now > l.base ? ' up' : l.now < l.base ? ' down' : ''));
      const note = l.mods.length ? `(元${l.base} ${l.mods.map(m => m.name ? `${m.name}×${m.mult}` : `×${m.mult} あと${m.turns}T`).join(' ')})` : '';
      row.append(el('span', 'k', l.label), el('b', null, String(l.now)), el('small', null, note));
      stats.append(row);
    }
    const traits = [u.trait, u.trait2].map(traitInfo).filter(Boolean)
      .map(tr => el('div', 'd-row', `${tr.name}: ${tr.text}${tr.name === '一度だけ復活' && u.traitUsed ? '(使用済み)' : ''}`));
    const trait = traits.length ? traits : [el('div', 'd-row', 'なし')];
    const skillRows = skillsOf(u).map((sk, i) => {
      const row = el('div', 'd-skill' + (i === 3 ? ' sp' : ''));
      const cost = i === 3 ? 'ゲージMAXで使える' : sk.mp ? `MP ${sk.mp}` : 'MP 0';
      const top = el('div', 'd-sk-top');
      top.append(el('b', null, (i === 3 ? '必殺 ' : '') + sk.name), el('span', 'cost', cost));
      row.append(top, el('div', 'd-sk-text', describeSkill(sk)));
      // 必殺技の連携ボーナス(仲間と同じターンに必殺技を撃つと付く。2026-12-18)
      if (i === 3 && comboText(sk)) row.append(el('div', 'd-sk-combo', `${comboText(sk)}`));
      return row;
    });
    const states = [];
    for (const d of u.dots || []) states.push(`${BALANCE.dots[d.kind]?.name ?? d.kind} あと${d.turns}ターン(ターンの終わりに ${d.dmg} ダメージ${d.kind === 'devour' ? '・かけた相手が回復' : ''})`);
    for (const m of u.mods || []) {
      const label = statLines(u).find(l => l.key === m.stat)?.label ?? (m.stat === 'gauge' ? '必殺ゲージの上昇量' : m.stat);
      states.push(`${label}×${m.mult} あと${m.turns}ターン`);
    }
    if (u.healBlock > 0) states.push(`回復無効 あと${u.healBlock}ターン`);
    const timed = (u.marks || []).filter(m => !m.keep), kept = (u.marks || []).length - timed.length;
    if (timed.length) states.push(`マーキング ×${timed.length} あと${Math.max(...timed.map(m => m.turns))}ターン`);
    if (kept) states.push(`残り香 ×${kept}`);
    if (skillsOf(u).some(sk => sk.caffeine)) states.push(u.addicted && u.healBlock > 0 ? 'カフェイン中毒' : `カフェイン ${u.caffeine || 0}/${BALANCE.caffeineLimit}`);
    if (u.guarding) states.push('かばう構え(このターン)');
    if (u.countering) states.push('反撃の構え(このターン)');
    if (u.rage && u.alive) states.push('逆鱗モード 全ステータス×1.5・受けるダメージ×0.4');
    if (!u.alive) states.push('戦闘不能');

    const keep = scroll.scrollTop;
    scroll.replaceChildren(
      head,
      sec('ステータス', stats),
      sec('特性', ...trait),
      sec('技', ...skillRows),
      sec('状態', ...(states.length ? states.map(t => el('div', 'd-row', t)) : [el('div', 'd-row', 'なし')])),
    );
    scroll.scrollTop = keep;
  }

  // アレンのページ: HP・追撃の強さ・状態
  function allenDetail(u, bar, flip) {
    const sec = (title, ...rows) => { const d = el('div', 'd-sec'); d.append(el('div', 'd-title', title), ...rows); return d; };
    const head = el('div', 'd-head'), who = el('div', 'd-who'), nm = el('div', 'd-name');
    if (u.side !== mySide) nm.append(el('em', null, '相手'));
    nm.append(el('span', null, 'アレン'));
    who.append(nm, bar('HP', 'hp', u.dog.hp, u.dog.max));
    head.append(portrait(u, 'face', { face: 'allen', src: `assets/chars/${u.charId}.jpg` }), who, flip);
    const mult = Math.round(BALANCE.dog.stayMult ** (u.stay || 0) * 100) / 100;
    const atk = Math.round(statLines(u).find(l => l.key === 'atk').now * mult);
    const stats = el('div', 'd-stats');
    const row = (k, v, note = '') => { const r = el('div', 'd-stat' + (note ? ' up' : '')); r.append(el('span', 'k', k), el('b', null, String(v)), el('small', null, note)); return r; };
    stats.append(row('攻撃', atk, mult > 1 ? `(${u.name}の攻撃 ×${mult})` : ''));
    const states = [];
    if (u.dog.alive) states.push(`まて ${u.stay || 0}/${BALANCE.dog.stayMax}`);
    else states.push('戦闘不能');
    return [head, sec('ステータス', stats), sec('状態', ...states.map(t => el('div', 'd-row', t)))];
  }

  // ---- 演出 ----
  const clock = createClock({ speed: opts.speed || 1 });
  const quality = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.hardwareConcurrency <= 4 ? 'low' : 'high';
  let battleScope, beatScope;
  function stopFx() {
    battleScope?.cancel();
    battleScope = beatScope = null;
  }

  function runFx(b, before) {
    battleScope ??= createScope(clock);
    beatScope = battleScope.child();
    if (!b.ms || !b.fx.length) return;
    const stage = {
      root, layer: fxLayer, card: id => cards[id],
      fxc: createFxCanvas(beatScope, fxLayer, QUALITY[quality]),
      hero(id) {
        const u = getUnit(shown, id), mirror = u.side !== mySide;
        setHero(id, mirror);
        return { mirror, name: u.name };
      },
      pic: id => portrait(getUnit(shown, id), 'bust'),
    };
    playBeatFx({ scope: beatScope, stage, quality }, b, before);
  }

  function applyBeat(b, withFx) {
    if (b.line) { history.push(...(b.history || [b.line])); setLine(b.line.text, b.line.kind); }   // まとめたコマは履歴に1人ずつ
    const before = new Map();
    if (b.parcel) {
      const { type, actor, target, due } = b.parcel;
      const list = shown.parcels ??= [];
      if (type === 'parcel') list.push({ from: actor, to: target, due });
      else {
        // 再配達ではターンの途中で届くので、期日が今のターンのものがなければ同じ宛先の一番早い荷物を消す
        let i = list.findIndex(p => p.from === actor && p.to === target && p.due === shown.turn);
        if (i < 0) i = list.findIndex(p => p.from === actor && p.to === target);
        if (i >= 0) list.splice(i, 1);
      }
    }
    // 宛先が倒れたら、その宛先の荷物は消える(エンジンと同じ。あとで蘇っても戻らない)
    for (const p of b.patch) if (p.set.alive === false && shown.parcels?.length) shown.parcels = shown.parcels.filter(x => x.to !== p.unit);
    for (const p of b.patch) if (withFx && p.set.hp != null) {
      const u = getUnit(shown, p.unit);
      before.set(p.unit, { from: u.hp / u.stats.hp, to: p.set.hp / u.stats.hp });
    }
    for (const p of b.patch) Object.assign(getUnit(shown, p.unit), structuredClone(p.set));
    drawUnits();
    if (!withFx) return;
    runFx(b, before);
    const v = b.voice ? audio?.playVoice(b.voice.friend, b.voice.cue, { overlap: true }) : null;
    if (b.se) audio?.playSe(b.se);
    return v || null;
  }

  function step() {
    beatScope?.cancel();
    cancelBeat = null;
    if (!beats.length) { finishPlayback(); return; }
    const b = beats.shift();
    const v = applyBeat(b, true);
    cancelBeat = scheduleBeat(b.ms, b.waitVoice ? v : null, step);
  }

  function finishPlayback() {
    cancelBeat?.(); cancelBeat = null;
    while (beats.length) { const b = beats.shift(); if (b.line) history.push(...(b.history || [b.line])); }
    stopFx();
    shown = resolved.state;
    if (shown.winner) {
      showResult();
    } else {
      phase = 'pick';
      picker = createPicker(shown, mySide, picker);   // 前のターンの技と対象を引き継ぐ
      history.push({ text: `— ターン ${shown.turn} —`, kind: 'info' });
    }
    draw();
    const done = onPlaybackEnd; onPlaybackEnd = null;
    done?.();
  }

  // 決着の画面(reason: 降参など、決着のわけを1行添える)
  function showResult(reason = '') {
    phase = 'over';
    const win = shown.winner === mySide;
    // 強敵戦(2026-12-16): 倒せば「撃破!」、倒せなくても負けではなく「挑戦終了」(ダメージは残る)
    const r = shown.raid
      ? el('div', 'result ' + (win ? 'win' : 'draw'), win ? '撃破!' : '挑戦終了')
      : el('div', 'result ' + (shown.winner === 'draw' ? 'draw' : win ? 'win' : 'lose'),
        shown.winner === 'draw' ? '引き分け' : win ? '勝利!' : '敗北…');
    // 決着のボタン: 行き先に合わせた文字(「ホームに戻る」と書いてホームに戻らなかったので。2026-12-16 レビュー)。CPU戦は「もう一度戦う」も
    const home = el('button', onRetry ? '' : 'primary', leaveLabel);
    home.addEventListener('click', () => onLeave());
    if (reason) r.append(el('div', 'result-note', reason));
    const note = resultNote();   // 石 +100 など
    if (note) r.append(amountEl('div', 'result-note', note));
    const row = el('div', 'result-btns');
    if (onRetry) { const again = el('button', 'primary', retryLabel); again.addEventListener('click', () => onRetry()); row.append(again); }
    row.prepend(home);
    r.append(row);
    root.append(r);
    audio?.playBgm(shown.winner === 'draw' || !win ? 'bgm-lose' : 'bgm-win', { loop: false });
  }

  // 今のキャラの行動の残りを飛ばし(表示だけ反映)、次のキャラの行動(head の beat)から再生を続ける
  function skipAction() {
    cancelBeat?.(); cancelBeat = null;
    audio?.stopVoice?.();
    stopFx();
    while (beats.length && !beats[0].head) applyBeat(beats.shift(), false);
    step();
  }

  // 練習の再生中は画面のどこかを短くタップすると今のキャラの行動を飛ばす(指を離したとき)。
  // 長押し(キャラの詳細)・上のボタン・重ねた画面の中では飛ばさない。飛ばしたタップはキャラの選択にしない
  const onSkipTap = e => {
    if (!canSkip || phase !== 'play' || e.target.closest('.top, .overlay')) return;
    if (afterLong) return;
    e.stopPropagation(); e.preventDefault();
    skipAction();
  };
  root.addEventListener('click', onSkipTap, true);
  const onPointerDown = () => { afterLong = false; };   // 新しいタップの始まり(長押しの名残りを消す)
  root.addEventListener('pointerdown', onPointerDown, true);

  history.push({ text: `— ターン ${state.turn} —`, kind: 'info' });
  draw();

  return {
    showTurn(result, done) {
      if (phase === 'over') return;
      if (phase === 'play') finishPlayback();   // 前のターンの再生中に次が届いたら、前を最後まで進めてから
      resolved = result;
      onPlaybackEnd = done || null;
      shown = structuredClone(shown);
      beats = buildTimeline(result.events, shown, mySide, opts.speed);
      phase = 'play';
      timerEl.textContent = '';
      draw();
      step();
    },
    // 降参などで、ターンの計算を待たずに決着させる。再生中ならそこで止める
    endMatch(winner, reason = '') {
      if (phase === 'over') return;
      cancelBeat?.(); cancelBeat = null;
      while (beats.length) { const b = beats.shift(); if (b.line) history.push(...(b.history || [b.line])); }   // ログを途中で切らない
      audio?.stopVoice?.();
      stopFx();
      timerEl.textContent = '';
      setLine('');
      for (const o of root.querySelectorAll('.overlay')) o.remove();
      detail = null;
      onPlaybackEnd = null;
      shown = { ...(resolved?.state && phase === 'play' ? resolved.state : shown), winner };
      showResult(reason);
      draw();
    },
    currentCommands() { return phase === 'pick' ? commandsOf(picker) : {}; },
    setRemaining(ms) { timerEl.textContent = phase === 'pick' || phase === 'wait' ? fmtTime(ms) : ''; },
    setSettings(s) { opts = { ...s, ...(canSpeed ? {} : { speed: 1 }) }; clock.setSpeed(opts.speed); drawControls(); },
    destroy() { stopFx(); destroyed = true; audio?.stopVoice?.(); clearInterval(iconTimer); cancelBeat?.(); cancelBeat = null; root.removeEventListener('click', onSkipTap, true); root.removeEventListener('pointerdown', onPointerDown, true); root.classList.remove('playing'); root.replaceChildren(); },
  };
}
