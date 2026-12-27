import { drawEvent as drawEventScreen } from '../event-screen.js';
import { activeTeam } from '../../game/teams.js';
import { eventState } from '../../game/event.js';
import { sendRaid, challengeRaid, showRaidProfile } from '../raid-net.js';

export default {
  id: 'event', title: 'イベント', tabbar: true, root: false,
  open(params, ctx) {
    const { getSave, setSave, audio, startRaid, nav } = ctx;
    // みんなで倒すレイド: 送れていないダメージがあれば送る(2026-12-25)
    const e = eventState(Date.now());
    if (e?.ev.kind === 'raid' && ctx.canEdit()) sendRaid({ getSave, setSave, ev: e.ev }).catch(() => {});
    ctx.claimRankGifts?.();
    drawEventScreen({ getSave, setSave, audio,
      onChallenge: ev => (ev.kind === 'raid' ? challengeRaid({ getSave, startRaid, nav, button: document.querySelector('#event .ev-go') }, ev) : startRaid(ev)), onExchange: () => nav.go('shop', { tab: 'exchange' }),
      onHold: p => showRaidProfile(p, { goFriends: () => nav.go('friends') }),
      canChallenge: () => (activeTeam(getSave()) ? '' : '編成がありません。「強化・編成」でチームを組んでください') });
  },
};
