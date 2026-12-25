import { CHARACTERS } from '../data/characters.js';
import { grantCharacter } from './save.js';

// チケットと、プレゼントBOXの品物(2026-12-25)
// いつかのチケット: 持っているだけ(将来の新しいキャラ用。中身は伝えない)
// SSR確定交換チケット: 恒常の SSR から1人を選ぶ。持っていれば覚醒石

export const ssrChoices = () => Object.values(CHARACTERS).filter(c => c.rank === 'SSR' && !c.hidden && !c.limited).map(c => c.id);

const ticketsOf = save => ({ someday: save.tickets?.someday || 0, ssr: save.tickets?.ssr || 0 });

export function useSsrTicket(save, charId) {
  const t = ticketsOf(save);
  if (t.ssr < 1 || !ssrChoices().includes(charId)) return null;
  const stone = !!save.roster[charId];
  return { save: { ...grantCharacter(save, charId), tickets: { ...t, ssr: t.ssr - 1 } }, stone };
}

// items: { stones, drops, someday, ssrTicket }(無いものは0)
export function addItems(save, items = {}) {
  const t = ticketsOf(save);
  return {
    ...save,
    stones: save.stones + (items.stones || 0),
    drops: (save.drops || 0) + (items.drops || 0),
    tickets: { someday: t.someday + (items.someday || 0), ssr: t.ssr + (items.ssrTicket || 0) },
  };
}

const ITEM_NAMES = [['stones', '星片'], ['drops', '深層の雫'], ['someday', 'いつかのチケット'], ['ssrTicket', 'SSR確定交換チケット']];
export const itemsText = items => ITEM_NAMES.filter(([k]) => items[k] > 0).map(([k, n]) => `${n} ${items[k]}`).join('・');
