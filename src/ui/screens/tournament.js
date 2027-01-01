import { openTournament } from '../tournament-screen.js';

export default {
  id: 'tournament', title: '', tabbar: false, root: false,
  open(params, ctx) {
    return openTournament(ctx);
  },
};
