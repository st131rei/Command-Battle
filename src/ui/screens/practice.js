import { CHARACTERS } from '../../data/characters.js';
import { CPU_MAX, cpuLevel } from '../../game/cpu.js';
import { cpuWord, practiceStoneMult } from '../../game/practice.js';
import { powerOfStats } from '../../game/power.js';
import { HARD_RULES, hardRule } from '../../game/hard.js';
import { portrait } from '../portrait.js';
import { onLongPress, showCharDetail } from '../char-detail.js';
import { activeTeam } from '../../game/teams.js';
import { $, el, amounts } from '../dom.js';
import { readText, writeText } from '../../game/prefs.js';

export default {
  id: 'practice', title: '通常戦', tabbar: true, root: false,
  open(params, ctx) {
    ctx.practice.renderPracticeTeam();
  },
};

export function bindPractice(ctx) {
  const { storage, getSave, setSave, audio, myFighters, myTotal, nav, startPractice } = ctx;
  // 通常戦: 使う編成を顔で見せる・CPU の強さ(Lv1〜10)を選ぶ
  const CPU_KEY = 'cb-cpu-level';
  let cpuLv = Math.min(CPU_MAX, Math.max(1, parseInt(readText(storage, CPU_KEY), 10) || 1));
  function renderPracticeTeam() {
    const ids = activeTeam(getSave());
    const box = $('practice-team');
    const team = myFighters();
    if (!ids) box.replaceChildren(el('p', 'p-empty', '編成なし。ランダムな3人で戦い、星片と Lv は変わりません'));
    else {
      box.replaceChildren(...team.map(f => {
        const c = CHARACTERS[f.charId], d = el('div', 'pt-member');
        const info = el('div', 'pt-info');
        info.append(el('span', 'rk ' + c.rank.toLowerCase(), c.rank), el('b', 'nm', c.name), el('span', 'pw', `戦闘力 ${powerOfStats(f.charId, f.stats, f.deep)}`));
        d.append(portrait({ ...c, charId: f.charId }, 'bust'), info);
        // 長押しで詳細。その場で Lv強化・覚醒・ステータスもできる(画面は移らない。2026-12-18)
        onLongPress(d, () => showCharDetail(f.charId, getSave().roster[f.charId], { grow: { getSave, setSave, audio, onChange: renderPracticeTeam } }));
        return d;
      }));
    }
    $('practice-power').textContent = ids ? `合計 戦闘力 ${myTotal()}` : '';
    $('cpu-lv').textContent = `Lv ${cpuLv}`;
    $('cpu-desc').textContent = cpuWord(cpuLv);
    $('cpu-minus').disabled = cpuLv <= 1;
    $('cpu-plus').disabled = cpuLv >= CPU_MAX;
    const mine = myTotal();
    const mult = Math.round(practiceStoneMult(cpuLv, hardOn(), mine) * 100) / 100;
    $('cpu-note').replaceChildren(...amounts(ids
      ? `相手の戦闘力 約${cpuLevel(cpuLv).power}\n勝利報酬 星片 ×${mult}`
      : ''));
    $('btn-practice').disabled = false;
    renderHard();
    $('btn-practice').textContent = hardOn() ? '裏モードで戦う' : '戦う';
  }
  // 裏モード: CPU Lv7 以上に勝つと出てくる。縛りを選んで戦う(選んだものは覚えておく)
  const HARD_KEY = 'cb-hard';
  let hard = (() => { try { return JSON.parse(readText(storage, HARD_KEY)) || {}; } catch { return {}; } })();
  hard = { on: hard.on === true, rule: hardRule(hard.rule).id };
  const saveHard = () => writeText(storage, HARD_KEY, JSON.stringify(hard));
  const hardOn = () => !!getSave().hardUnlocked && hard.on;
  // 裏モードで今の編成が縛りに合っているか。合っていなければ理由
  function hardProblem() {
    const ids = activeTeam(getSave());
    if (!ids) return '裏モードは編成が必要です';
    return hardRule(hard.rule).check(getSave(), ids);
  }
  function renderHard() {
    const box = $('hard-box');
    box.hidden = !getSave().hardUnlocked;
    $('practice').classList.toggle('with-hard', !box.hidden);   // 裏モードの欄があるときは詰めて表示
    if (box.hidden) return;
    const r = hardRule(hard.rule);
    $('hard-toggle').textContent = hard.on ? '裏モード ON' : '裏モード OFF';
    $('hard-toggle').classList.toggle('on', hard.on);
    $('hard-rule-row').hidden = !hard.on;
    $('hard-name').textContent = `縛り: ${r.name}`;
    const p = hard.on ? hardProblem() : '';
    $('hard-msg').textContent = p || '';
    $('btn-practice').disabled = !!p;
  }
  $('hard-toggle').addEventListener('click', () => { hard.on = !hard.on; saveHard(); audio.playSe('se-tap'); renderPracticeTeam(); });
  const stepRule = d => {
    const i = HARD_RULES.findIndex(r => r.id === hard.rule);
    hard.rule = HARD_RULES[(i + d + HARD_RULES.length) % HARD_RULES.length].id;
    saveHard(); audio.playSe('se-tap'); renderPracticeTeam();
  };
  $('hard-prev').addEventListener('click', () => stepRule(-1));
  $('hard-next').addEventListener('click', () => stepRule(1));

  const setCpuLv = n => {
    cpuLv = Math.min(CPU_MAX, Math.max(1, n));
    writeText(storage, CPU_KEY, String(cpuLv));
    audio.playSe('se-tap');
    renderPracticeTeam();
  };
  $('cpu-minus').addEventListener('click', () => setCpuLv(cpuLv - 1));
  $('cpu-plus').addEventListener('click', () => setCpuLv(cpuLv + 1));

  $('btn-practice').addEventListener('click', startPractice);
  $('practice-teams').addEventListener('click', () => { audio.playSe('se-tap'); nav.go('teams'); });

  return { renderPracticeTeam, hardOn, hardProblem, get cpuLv() { return cpuLv; } };
}
