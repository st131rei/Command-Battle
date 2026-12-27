import { openRoster } from '../roster-screen.js';

export default {
  id: 'roster', title: 'キャラクター強化', tabbar: true, root: false,
  open(params, ctx) {
    return openRoster({
      ...ctx, start: params.start,
      onDeep: charId => {
        params.start = charId;
        ctx.nav.go('deep', { charId });
      },
    });
  },
};
