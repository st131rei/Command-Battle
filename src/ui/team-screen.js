import { managerOf, ownedTeachers, setManager } from '../game/managers.js';
import { managerSlot } from './char-detail.js';
import { CHARACTERS } from '../data/characters.js';
import { levelOf } from '../game/growth.js';
import { portrait, unitOf } from './portrait.js';
import { onLongPress, showCharDetail } from './char-detail.js';
import { powerOf, byPower } from '../game/power.js';
import { TEAM_SLOTS, teamsOf, teamError, setTeam, setActive, activeSlot } from '../game/teams.js';
import { $, el, noCharacters, rankTag } from './dom.js';

// 編成画面。3つの枠のうち1つを編集し、3人そろって正しければその場で保存する
export function openTeams({ getSave, setSave, audio, canEdit = () => true, goGacha = null }) {
  let slot = activeSlot(getSave());
  let draft = teamsOf(getSave())[slot] ? [...teamsOf(getSave())[slot]] : [];
  let msg = '';
  let dirty = false;   // 選びかけ(保存していない入れ替え)がある

  // 長押しの詳細で、その場で Lv強化・覚醒・ステータス(画面は移らない。戦闘力の表示は育てたら描き直す。2026-12-18)
  const grow = { getSave, setSave, audio, onChange: () => render() };
  const load = s => { slot = s; draft = teamsOf(getSave())[s] ? [...teamsOf(getSave())[s]] : []; msg = ''; dirty = false; };

  function toggle(id) {
    if (!canEdit()) return;
    if (draft.includes(id)) draft = draft.filter(x => x !== id);
    else if (draft.length < 3) draft = [...draft, id];
    else { msg = '3人まで。外してから入れてください'; render(); return; }
    audio?.playSe('se-tap');
    dirty = true;
    if (draft.length === 3) {
      const err = teamError(getSave(), draft);
      if (err) msg = err;
      else {
        if (!setSave(setTeam(getSave(), slot, draft)).ok) return false;
        msg = '保存しました';
        dirty = false;
      }
    } else msg = '';
    render();
  }

  function render() {
    const save = getSave();
    const saved = teamsOf(save);
    $('teams-tabs').replaceChildren(...Array.from({ length: TEAM_SLOTS }, (_, i) => {
      const b = el('button', (i === slot ? 'on' : '') + (i === activeSlot(save) ? ' active' : ''), `編成 ${i + 1}`);
      b.onclick = () => { load(i); render(); };
      return b;
    }));
    $('teams-slots').replaceChildren(...[0, 1, 2].map(i => {
      const id = draft[i];
      const b = el('button', 'team-slot' + (id ? ' filled' : ''));
      if (id) {
        b.append(portrait(unitOf(id), 'face'), el('span', 'ts-name', `${CHARACTERS[id].rank} ${CHARACTERS[id].name}`), el('span', 'pw', `戦闘力 ${powerOf(id, save.roster[id])}`));
        b.onclick = () => toggle(id);
        onLongPress(b, () => showCharDetail(id, getSave().roster[id], { grow }));
      } else b.textContent = '空き';
      return b;
    }));
    $('teams-slots').append(managerSlot(ownedTeachers(save), managerOf(save, slot), id => {
      if (!canEdit() || !setSave(setManager(getSave(), slot, id)).ok) return;
      render();
    }, { card: true }));
    const valid = draft.length === 3 && !teamError(save, draft) && saved[slot];
    // 使っている編成は、押せないボタンでなく「使用中」の札で見せる(薄くて読めなかったので。2026-12-16 レビュー)
    const using = activeSlot(save) === slot && valid;
    $('teams-use').disabled = !valid || using;
    $('teams-use').classList.toggle('using', using);
    $('teams-use').textContent = using ? '★ 使用中の編成' : 'この編成を使う';
    const total = draft.reduce((a, id) => a + (save.roster[id] ? powerOf(id, save.roster[id]) : 0), 0);
    $('teams-msg').classList.toggle('guide', !msg && draft.length < 3);
    $('teams-msg').textContent = msg || (draft.length < 3 ? `あと ${3 - draft.length} 人` : `チームの戦闘力 ${total}`);
    const ids = byPower(save);   // 戦闘力の高い順
    $('teams-pool').replaceChildren(...(ids.length ? ids.map(id => {
      const c = CHARACTERS[id];
      const b = el('button', 'pool-item' + (draft.includes(id) ? ' in' : ''));
      const nm = el('span', 'pi-name');
      // 1行目: レア度と名前、2行目: Lv と戦闘力(名前の長さで折り返さないように分ける)
      const top = el('span', 'pi-top');
      top.append(rankTag(c.rank), el('b', null, c.name), ...(c.limited ? [el('small', 'ltd', '限定')] : []));
      nm.append(top, el('span', 'pw', `Lv${levelOf(save.roster[id].exp).level}・戦闘力 ${powerOf(id, save.roster[id])}`));
      b.append(portrait(unitOf(id), 'face'), nm);
      b.onclick = () => toggle(id);
      onLongPress(b, () => showCharDetail(id, getSave().roster[id], { grow }));
      return b;
    }) : [noCharacters(goGacha, audio)]));
  }

  $('teams-use').onclick = () => { if (!setSave(setActive(getSave(), slot)).ok) return false; msg = ''; render(); };
  render();
  // 外(クラウド・別のタブ)でセーブが変わったら描き直す。選びかけはそのまま残す(手持ちから消えたキャラだけ外す)
  return { refresh() {
    if (dirty) draft = draft.filter(id => getSave().roster[id]);
    else { const m = msg; load(slot); msg = m; }
    render();
  } };
}
