import { drawEvent as drawEventScreen } from '../event-screen.js';
import { activeTeam } from '../../game/teams.js';

export default {
  id: 'event', title: 'イベント', tabbar: true, root: false,
  open(params, ctx) {
    const { getSave, setSave, audio, startRaid, nav } = ctx;
    drawEventScreen({ getSave, setSave, audio, onChallenge: startRaid, onExchange: () => nav.go('shop', { tab: 'exchange' }),
      canChallenge: () => (activeTeam(getSave()) ? '' : '編成がありません。「強化・編成」でチームを組んでください') });
  },
};
