export default {
  id: 'friends', title: '', tabbar: false, root: false,
  invites: true,
  open(params, ctx) {
    ctx.friends.open();
  },
};
