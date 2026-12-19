import { openTeams } from '../team-screen.js';

export default {
  id: 'teams', title: 'チーム編成', tabbar: true, root: false,
  open(params, ctx) {
    return openTeams(ctx);
  },
};
