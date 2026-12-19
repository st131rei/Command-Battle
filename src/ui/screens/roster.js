import { openRoster } from '../roster-screen.js';

export default {
  id: 'roster', title: 'キャラクター強化', tabbar: true, root: false,
  open(params, ctx) {
    return openRoster({
      ...ctx, start: params.start,
      onDeep: ctx.deepReady ? charId => {
        params.start = charId;
        ctx.nav.go('deep', { charId });
      } : null,
    });
  },
};
