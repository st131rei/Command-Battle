import { mountAmbient } from '../ambient.js';
import { $ } from '../dom.js';

export default {
  id: 'arena', title: 'バトル', tabbar: true, root: true,
  show(ctx) {
    const stopWatch = ctx.watchEvent();
    const ambient = mountAmbient($('app'), {
      image: 'assets/ui/bg-arena.jpg', ratio: 1600 / 900,
      lights: [[7.5, 22, 4.2], [14.6, 30, 5.4], [24, 38, 3.7]],
      fog: true, motes: 20,
    });
    return () => { ambient.stop(); stopWatch(); };
  },
  open(params, ctx) {
    ctx.drawArena();
    return { refresh() {} }; // 外部保存で入口の表示を初期化しない
  },
};
