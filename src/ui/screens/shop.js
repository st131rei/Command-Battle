import { openShop } from '../shop-screen.js';
import { exchangeTab } from '../event-screen.js';

export default {
  id: 'shop', title: 'ショップ', tabbar: true, root: true,
  open({ tab }, ctx) {
    const { deepReady, getSave, setSave, audio } = ctx;
    const ex = exchangeTab({ deepReady, getSave, setSave, audio });
    return openShop({ ...ctx, tab, extraTabs: ex ? [ex] : [] });
  },
};
