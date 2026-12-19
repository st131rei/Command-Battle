import { openStones } from '../stones-screen.js';

export default {
  id: 'stones', title: '覚醒石変換', tabbar: true, root: false,
  open(params, ctx) {
    return openStones(ctx);
  },
};
