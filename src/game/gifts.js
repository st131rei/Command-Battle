import { GIFTS } from '../data/gifts.js';
import { grantCharacter } from './save.js';

export function pendingGifts(save, now = Date.now()) {
  return GIFTS.filter(g => (g.start == null || now >= g.start) && !save.gifts?.includes(g.id));
}

export function nextCelebration(save, now = Date.now()) {
  return pendingGifts(save, now).find(g => g.celebrate && !save.giftsSeen?.includes(g.id));
}

export function markGiftSeen(save, id) {
  if (save.giftsSeen?.includes(id)) return save;
  return { ...save, giftsSeen: [...(save.giftsSeen ?? []), id] };
}

export function claimGifts(save, ids, now = Date.now()) {
  const received = [];
  for (const gift of pendingGifts(save, now)) {
    if (!ids.includes(gift.id)) continue;
    received.push({ gift, stone: !!save.roster[gift.char] });
    save = {
      ...grantCharacter(save, gift.char),
      gifts: [...(save.gifts ?? []), gift.id],
    };
  }
  return { save, received };
}
