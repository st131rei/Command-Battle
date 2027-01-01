export default {
  id: 'friends', title: '', tabbar: false, root: false,
  invites: true,
  open(params, ctx) {
    ctx.friends.open();
    // ほかのタブ・クラウドからセーブが届いても開き直さない(入力中の名前やコード、知らせの文を消さないように)
    return { refresh() {} };
  },
};
