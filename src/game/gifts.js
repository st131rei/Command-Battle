import { GIFTS } from '../data/gifts.js';
import { grantCharacter } from './save.js';
import { addItems } from './tickets.js';

// GIFTS(決まったプレゼント)と、セーブに積んだ品物のプレゼント(save.boxGifts。レイドの順位の報酬など)
export function pendingGifts(save, now = Date.now()) {
  return [...GIFTS, ...(save.boxGifts ?? [])].filter(g => (g.start == null || now >= g.start) && !save.gifts?.includes(g.id));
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
    if (!ids.includes(gift.id) || received.some(r => r.gift.id === gift.id)) continue;   // 同じ id は1回だけ
    received.push({ gift, stone: !!gift.char && !!save.roster[gift.char] });
    if (gift.char) save = grantCharacter(save, gift.char);
    if (gift.items) save = addItems(save, gift.items);
    save = {
      ...save,
      gifts: [...(save.gifts ?? []), gift.id],
      ...(save.boxGifts ? { boxGifts: save.boxGifts.filter(g => g.id !== gift.id) } : {}),
    };
  }
  return { save, received };
}
