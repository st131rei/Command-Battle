import { CHARACTERS } from '../../data/characters.js';
import { ownedIds } from '../../game/save.js';
import { byPower } from '../../game/power.js';
import { portrait } from '../portrait.js';
import { $ } from '../dom.js';

// 強化・編成の入口: 左にキャラ(手持ちからランダム)、右に「キャラクター強化」「チーム編成」の札と「覚醒石変換」
let upgradeSpeaker;

export default {
  id: 'upgrade', title: '強化・編成', tabbar: true, root: true,
  open(params, ctx) {
    const { showTeam } = ctx;
    const save = ctx.getSave();
    const shown = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
    const owned = ownedIds(save).filter(id => !CHARACTERS[id].hidden);
    const pool = owned.length ? owned : shown;
    upgradeSpeaker ??= pool[Math.floor(Math.random() * pool.length)];
    const put = (box, c) => box.replaceChildren(...(c ? [portrait({ ...CHARACTERS[c], charId: c }, 'bust')] : []));
    put($('upgrade-pic'), upgradeSpeaker);
    $('upgrade-speaker').textContent = CHARACTERS[upgradeSpeaker].name;
    const strongest = byPower(save).find(id => !CHARACTERS[id].hidden);
    put($('up-roster').querySelector('.a-pic'), strongest);
    $('up-roster').querySelector('small').textContent = `手持ち ${owned.length}人`;
    showTeam($('up-teams'));
  },
};
