import { openTower } from '../tower-screen.js';

export default {
  id: 'tower', title: '深層の塔', tabbar: true, root: false,
  open(params, ctx) {
    return openTower({ ...ctx, onChallenge: ctx.startTower, onTeams: ctx.goTeams });
  },
};
