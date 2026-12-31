import { openGacha } from '../gacha-screen.js';

export default {
  id: 'gacha', title: 'ガチャ', tabbar: true, root: true,
  open(params, ctx) {
    return openGacha(ctx, params.bannerId);
  },
};
