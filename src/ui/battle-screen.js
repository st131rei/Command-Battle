import { MANAGERS } from '../data/managers.js';
import { managerBadge, showManagerDetail, detailTabs, onLongPress } from './char-detail.js';
import { aliveUnits, enemySide, getUnit, skillsOf, nativeSkills } from '../battle/state.js';
import { voiceOf } from '../data/characters.js';
import { smallActive } from '../battle/commands.js';
import { dogId, dogOwner } from '../battle/dog.js';
import { buildTimeline, iconsOf, iconPage, scheduleBeat } from './timeline.js';
import { portrait } from './portrait.js';
import { BALANCE } from '../data/balance.js';
import { skillSummary } from './describe.js';
import { detailNodes, applyParcelBeat } from './battle-detail.js';
import {
  setBan, setDelay, parcelSkillOf, delayOf, createPicker, currentUnit, skillOptions, chooseSkill, targetOptions, suggestedTarget, tapUnit, toggleAnchor, toggleStage, isSecondStage, isComplete, commandsOf,
} from './picker.js';
import { createClock, createScope } from './fx/core.js';
import { createFxCanvas } from './fx/canvas.js';
import { QUALITY } from './fx/presets.js';
import { playBeatFx } from './fx/beat.js';
import { el, amountEl } from './dom.js';

const fmtTime = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const restart = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };

// バトル画面。shown は表示の基準、picker は自分の選択。
// 再生中(play)は、canSkip(練習)ならタップで今のキャラの行動を飛ばす。オンライン対戦は飛ばさない
export function mountBattle(root, { state, mySide, onGuide, onSubmit, onLeave, audio = null, settings = { speed: 1, muted: false }, onSettings = () => {}, canSkip = true, canSpeed = true, fixedSpeed = null, resultNote = () => '', onSurrender = null, surrenderText = '降参しますか？ 負けになります', leaveLabel = 'もどる', onRetry = null, retryLabel = 'もう一度戦う', tally = null }) {
  let shown = state;
  let picker = createPicker(state, mySide);
  let phase = 'pick';               // pick | wait | play | over
  let beats = [], cancelBeat = null, resolved = null, onPlaybackEnd = null;
  let detail = null;                // 開いている長押しの詳細 { ov, id, scroll }。進行に合わせて中身を描き直す
  let afterLong = false;            // 長押しが成立した後、次に指を置くまでの click では再生を飛ばさない
  // オンライン対戦は速さを固定(ふつうは等倍、フレンド対戦は2倍。2027-01-01)。両方の端末で同じ速さにして場面をそろえる
  const lockSpeed = s => (canSpeed ? s : { ...s, speed: fixedSpeed ?? 1 });
  let opts = lockSpeed({ ...settings });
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
  if (onGuide) {
    const guide = el('button', 'chip', '遊び方');
    guide.onclick = onGuide;
    chips.append(guide);
  }
  if (onSurrender) chips.append(giveUpBtn);
  top.append(turnEl, timerEl);
  const counts = {};
  const mineId = state.managers?.[mySide]?.id;
  const managerSkill = MANAGERS[mineId]?.skill;
  const managerBtn = el('button', 'chip manager-skill', '担任スキル');
  let targeting = false, managerCommand = null;
  for (const side of [enemySide(mySide), mySide]) {
    const manager = state.managers?.[side];
    if (!manager) continue;
    top.classList.add('with-manager');
    const badge = managerBadge(manager.id, 'manager-badge manager-' + (side === mySide ? 'ally' : 'enemy'));
    counts[side] = el('small');
    badge.append(counts[side]);
    top.append(badge);
  }
  if (mineId) {
    top.append(managerBtn);
    bindPress(managerBtn, () => {
      if (managerBtn.disabled) return;
      if (targeting || managerCommand) {
        targeting = false;
        managerCommand = null;
      } else if (['enemy', 'ally'].includes(managerSkill.target)) targeting = true;
      else managerCommand = { target: null };
      draw();
    }, () => showManagerDetail(mineId));
  }
  top.append(chips);

  function commands() {
    const out = commandsOf(picker);
    if (managerCommand) out['M' + mySide] = managerCommand;
    return out;
  }

  function managerTargets() {
    const side = managerSkill.target === 'enemy' ? enemySide(mySide) : mySide;
    return aliveUnits(shown, side).map(u => u.id);
  }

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
    card.append(portrait(u, 'face'), info, el('div', 'icons'));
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
  // 長押しで詳細。長押しの後の click は捨てる(char-detail.js の onLongPress。バトルの札はスクロールでは取り消さない)
  function bindPress(node, onClick, onLong) {
    let wasOver = false;
    node.addEventListener('pointerdown', () => { wasOver = phase === 'over'; });
    onLongPress(node, () => {
      // 押している間に決着した・画面を片付けたときは出さない(決着の後に押し始めたなら出す)
      if (destroyed || (phase === 'over' && !wasOver)) return false;
      afterLong = true;
      onLong();
    }, { scroll: false });
    node.addEventListener('click', onClick);
  }

  // ---- 描画 ----
  const unitName = id => dogOwner(shown, id) ? 'アレン' : getUnit(shown, id)?.name ?? '?';

  function drawUnits() {
    const cur = phase === 'pick' ? currentUnit(picker) : null;
    for (const side of Object.keys(counts)) counts[side].textContent = 'あと' + shown.managers[side].left + '回';
    const targets = targeting ? managerTargets() : phase === 'pick' ? targetOptions(shown, picker) : [];
    const suggested = !targeting && phase === 'pick' ? suggestedTarget(shown, picker) : null;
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
      const w = (v, max) => `${Math.max(0, Math.min(100, (100 * v) / max))}%`;
      const hpNum = c.querySelector('.hp-num');
      // 6桁の HP(レイドのボス)は万の単位で短く。正確な値はキャラクター状況で(2026-12-30)
      const man = v => `${(Math.floor(v / 1000) / 10).toFixed(1)}万`;
      const long = u.stats.hp >= 100000;
      hpNum.textContent = long ? `${man(u.hp)}/${man(u.stats.hp)}` : `HP ${u.hp}/${u.stats.hp}`;
      hpNum.classList.toggle('long', long);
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
          const one = x => {
            const name = skillsOf(u)[x.skill].name;
            if (!x.target) return name;
            const target = name + ' → ' + unitName(x.target);
            if (x.ban != null) return target + ' ' + nativeSkills(getUnit(shown, x.target))[x.ban].name;
            return x.delay ? target + ' ' + x.delay + 'ターン後' : target;
          };
          pickEl.textContent = (picker.anchors?.[u.id] ? '[最後] ' : '') + one(pk) + (pk.second ? ` / ${one(pk.second)}` : '');
        } else pickEl.textContent = '未選択';
        pickEl.classList.toggle('empty', !pk);
      } else if (tally && u.id === tally.unit) {
        // レイド: ボスの札の技の欄に、この挑戦でボスに与えたダメージ。自己ベストを超えたら光らせる(2026-12-30)
        const pickEl = c.querySelector('.pick'), n = Math.max(u.lost ?? 0, tally.start - u.hp);
        pickEl.classList.remove('none');
        const best = tally.best > 0 && n > tally.best;
        pickEl.textContent = `${best ? '新記録' : '今回'} ${n.toLocaleString('ja-JP')}`;
        pickEl.classList.toggle('best', best);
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
    const box = card.querySelector('.icons'), all = iconsOf(u, shown), list = iconPage(all, iconTick);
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
    for (const u of shown.units) if (iconsOf(u, shown).length > 4) drawIcons(cards[u.id], u);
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
        const skill = skillsOf(u)[o.index];
        const remaining = BALANCE.finePlayLimit - (u.finePlayUses ?? 0);
        const summary = skill.kind === 'finePlay'
          ? remaining > 0 ? `先制・被ダメージ×${BALANCE.finePlayTake}・残り${remaining}回` : '使用回数の上限に達しました'
          : skillSummary(skill);
        const b = el('button', 'skill' + (sp ? ' sp' : ''));
        const cost = sp ? (o.enabled ? 'MAX' : `${u.gauge}/${u.gaugeMax}`) : o.mp ? String(o.mp) : '—';
        const txt = el('span', 'txt');
        // 対象のない技は1回目のタップで「選んだ」状態になり、もう一度タップで決定
        const armed = picker.pendingSkill === o.index && !targetOptions(shown, picker).length;
        txt.append(el('span', 'nm', (sp ? '必殺 ' : '') + o.name), el('span', 'sub' + (armed ? ' again' : ''), armed ? 'もう一度タップで決定' : summary));
        b.append(txt, el('span', 'cost', cost));
        b.disabled = targeting || !o.enabled;
        if (u.ban?.skill === o.name) b.classList.add('banned');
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
    const pk = cur && picker.picks[cur];
    const showBan = pk?.ban != null && pk.skill === picker.pendingSkill;
    delays.classList.toggle('ban-options', showBan);
    delays.hidden = phase !== 'pick' || !cur || (!showBan && !parcelSkillOf(shown, picker, cur));
    delays.replaceChildren();
    if (!delays.hidden && showBan) {
      nativeSkills(getUnit(shown, pk.target)).slice(0, 3).forEach((skill, i) => {
        const btn = el('button', i === pk.ban ? 'on' : '', skill.name);
        btn.onclick = () => {
          picker = setBan(shown, picker, cur, i);
          draw();
        };
        delays.append(btn);
      });
    } else if (!delays.hidden) {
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
    managerBtn.disabled = phase !== 'pick' || !shown.managers?.[mySide]?.left;
    managerBtn.classList.toggle('selected', !!managerCommand || targeting);
    managerBtn.textContent = targeting || managerCommand ? '取り消す' : '担任スキル';
    if (phase === 'pick' && targeting) setLine(managerSkill.name + 'の対象を選んでください', 'hint');
    else if (phase === 'pick' && managerCommand) setLine(managerSkill.name + (managerCommand.target ? ' → ' + unitName(managerCommand.target) : ''), 'hint');
    doneBtn.disabled = targeting || phase !== 'pick' || !isComplete(shown, picker);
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
    if (targeting) {
      if (!managerTargets().includes(id)) return;
      managerCommand = { target: id };
      targeting = false;
      draw();
      return;
    }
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
    if (targeting || phase !== 'pick' || !isComplete(shown, picker)) return;
    audio?.playSe('se-decide');
    phase = 'wait';
    draw();
    onSubmit(commands());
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
    const key = JSON.stringify([dogView, u.hp, u.mp, u.gauge, u.alive, u.mods, u.dots, u.healBlock, u.guarding, u.countering, u.traitUsed, u.caffeine, u.addicted, u.marks, u.dog, u.stay, u.rage, u.spots, u.ban,
      u.alive && (shown.parcels ?? []).filter(p => p.to === u.id).map(p => p.due - shown.turn)]);
    if (key === detail.key) return;
    detail.key = key;
    // アレンの持ち主: ▶ でアレンのページに切り替える(2026-12-25 ユーザー指示)
    const flip = u.dog && el('button', 'd-flip', dogView ? '◀ ' + u.name : 'アレン ▶');
    if (flip) flip.addEventListener('click', e => { e.stopPropagation(); detail.dogView = !detail.dogView; fillDetail(); });
    const keep = scroll.scrollTop;
    scroll.replaceChildren(...detailNodes(u, { mySide, dogView, flip, state: shown }));
    scroll.scrollTop = keep;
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
    if (b.managerSide) shown.managers[b.managerSide].left--;
    if (b.line) { history.push(...(b.history || [b.line])); setLine(b.line.text, b.line.kind); }   // まとめたコマは履歴に1人ずつ
    const before = new Map();
    applyParcelBeat(shown, b);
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
      targeting = false;
      managerCommand = null;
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
    currentCommands() { return phase === 'pick' ? commands() : {}; },
    setRemaining(ms) { timerEl.textContent = phase === 'pick' || phase === 'wait' ? fmtTime(ms) : ''; },
    setSettings(s) { opts = lockSpeed({ ...s }); clock.setSpeed(opts.speed); drawControls(); },
    destroy() { stopFx(); destroyed = true; audio?.stopVoice?.(); clearInterval(iconTimer); cancelBeat?.(); cancelBeat = null; root.removeEventListener('click', onSkipTap, true); root.removeEventListener('pointerdown', onPointerDown, true); root.classList.remove('playing'); root.replaceChildren(); },
  };
}
