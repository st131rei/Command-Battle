import { SPECIAL_BANNERS } from './banners.js';

const banner = SPECIAL_BANNERS.find(b => b.id === 'pu-yamaguchi');
export const INTROS = [{
  id: 'yamaguchi-bb', char: banner.pickup, start: banner.start, end: banner.end,
  quote: ['塁に出る。', 'それが、俺の仕事だ。'],
  sounds: [[0, 'se-ssr-dark'], [7700, 'se-cutin'], [9200, 'se-hit-strong'], [9700, 'se-ssr-burst']],
  banner,
}];

export function introForChar(charId) {
  return INTROS.find(i => i.char === charId);
}

// again: 見たことがあっても出す(dev の ?intro で確かめるとき)
export function nextIntro(save, now, again = false) {
  return INTROS.find(i => i.start <= now && now < i.end && (again || !save.introsSeen?.includes(i.id)));
}

export function markIntroSeen(save, id) {
  return { ...save, introsSeen: [...(save.introsSeen ?? []), id] };
}
