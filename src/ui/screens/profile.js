import { openProfile } from '../profile-screen.js';

export default {
  id: 'profile', title: '', tabbar: false, root: false,
  open(params, ctx) {
    const { getSave, setSave, audio, friends, cloud } = ctx;
    openProfile({ getSave, setSave, audio, code: () => friends.myCode(), nameLocked: () => cloud.nameLocked() });
  },
};
