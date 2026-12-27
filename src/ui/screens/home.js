import { refreshHomeTeam } from '../home-team.js';
import { cosmeticStyle } from '../../game/shop.js';
import { $ } from '../dom.js';

export default {
  id: 'home', title: '', tabbar: true, root: true,
  homeBar: true,
  show(ctx) { ctx.renderHomeChar(); return ctx.watchEvent(); },
  open(params, ctx) {
    const { renderHomeProfile, renderHomeTeam, friends } = ctx;
    renderHomeProfile();
    friends.countRequests();
    renderHomeTeam();
    $('home').style.background = cosmeticStyle(ctx.getSave(), 'bg');
    return { refresh() { renderHomeProfile(); refreshHomeTeam($('home-team'), renderHomeTeam); } };
  },
};
