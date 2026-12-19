import { cosmeticStyle } from '../../game/shop.js';
import { $ } from '../dom.js';

export default {
  id: 'battle', title: '', tabbar: false, root: false,
  neon: false,
  open({ online, cpu }, ctx) {
    const { audio, openCpuBattle } = ctx;
    $('battle').style.background = cosmeticStyle(ctx.getSave(), 'mat');
    const match = online || openCpuBattle(cpu);
    const timer = ctx.liveTimer;
    return {
      refresh() {}, // 外部保存で対戦を初期化しない
      close() {
        clearInterval(timer);
        match.close();
        if (ctx.blocked) audio.stopBgm();
        else audio.playBgm('bgm-home');
      },
    };
  },
};
