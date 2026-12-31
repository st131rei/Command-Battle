import { SPECIAL_BANNERS } from './banners.js';

const banner = SPECIAL_BANNERS.find(b => b.id === 'pu-yamaguchi');
export const INTROS = [{
  id: 'yamaguchi-bb', char: banner.pickup, start: banner.start, end: banner.end,
  quote: ['塁に出る。', 'それが、俺の仕事だ。'],
  sounds: [[0, 'se-ssr-dark'], [6500, 'se-cutin'], [8000, 'se-hit-strong'], [8500, 'se-ssr-burst']],
  voice: 'select',
}];

export function nextIntro(save, now) {
  return INTROS.find(i => i.start <= now && now < i.end && !save.introsSeen?.includes(i.id));
}

export function markIntroSeen(save, id) {
  return { ...save, introsSeen: [...(save.introsSeen ?? []), id] };
}
