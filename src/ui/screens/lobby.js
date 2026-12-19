import { startOnline } from '../lobby.js';

export default {
  id: 'lobby', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const { nav } = ctx;
    // 対戦開始時だけ通信を引き継ぐ。取消・強制退出時はここで閉じる。
    let transferred = false;
    const session = startOnline(params.mode, {
      ...params.options, back: nav.back,
      onBattle() {
        transferred = true;
        nav.replace('battle', { online: session });
      },
    });
    params.session = session;
    return { refresh() {}, close() { if (!transferred) session.close(); } };
  },
};
