import { GIFTS } from '../data/gifts.js';
import { grantCharacter } from './save.js';

export function pendingGifts(save) {
  return GIFTS.filter(g => !save.gifts?.includes(g.id));
}

export function nextCelebration(save) {
  return pendingGifts(save).find(g => g.celebrate && !save.giftsSeen?.includes(g.id));
}

export function markGiftSeen(save, id) {
  if (save.giftsSeen?.includes(id)) return save;
  return { ...save, giftsSeen: [...(save.giftsSeen ?? []), id] };
}

export function claimGifts(save, ids) {
  const received = [];
  for (const gift of GIFTS) {
    if (!ids.includes(gift.id) || save.gifts?.includes(gift.id)) continue;
    received.push({ gift, stone: !!save.roster[gift.char] });
    save = {
      ...grantCharacter(save, gift.char),
      gifts: [...(save.gifts ?? []), gift.id],
    };
  }
  return { save, received };
}
