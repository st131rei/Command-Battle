import { CHARACTERS } from '../../data/characters.js';
import { ownedIds } from '../../game/save.js';
import { portrait } from '../portrait.js';
import { $ } from '../dom.js';

export default {
  id: 'menu', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const save = ctx.getSave();
    const pic = (id, c) => $(id).querySelector('.m-pic').replaceChildren(...(c ? [portrait({ ...CHARACTERS[c], charId: c }, 'bust')] : []));
    const shown = Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
    const owned = ownedIds(save).filter(id => !CHARACTERS[id].hidden);
    pic('btn-profile', save.profile.icon || owned[0] || shown[0]);
    // フレンドの札は、プロフィールの絵と見分けられるようにアイコン(2026-12-16 レビュー)
  },
};
