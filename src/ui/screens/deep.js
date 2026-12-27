import { openDeep } from '../deep-screen.js';

export default {
  id: 'deep', title: '深層解放', tabbar: true, root: false,
  open({ charId }, ctx) {
    const view = openDeep({ ...ctx, charId, onBack: ctx.nav.back });
    return { refresh(next) {
      if (next.roster[charId]) view.refresh();
      else ctx.nav.back(); // roster は未所持の start を一覧に戻す
    } };
  },
};
