import { SPECIAL_BANNERS } from './banners.js';

// bg: 最初の場面の絵(assets/ui/intro/<id>-<bg>.jpg)、prop: その場面の動き(ball: 送球 / pulse: 心電図)
const intro = (bannerId, more) => {
  const banner = SPECIAL_BANNERS.find(b => b.id === bannerId);
  return { char: banner.pickup, start: banner.start, end: banner.end, banner, ...more };
};
const SOUNDS = [[0, 'se-ssr-dark'], [7700, 'se-cutin'], [9200, 'se-hit-strong'], [9700, 'se-ssr-burst']];
const INTROS = [
  intro('bd-kazuma', { id: 'kazuma-bd', bg: 'hospital', prop: 'pulse', quote: ['大丈夫。', '誰も、倒れさせない。'], sounds: SOUNDS }),
  intro('pu-yamaguchi', { id: 'yamaguchi-bb', bg: 'stadium', prop: 'ball', quote: ['塁に出る。', 'それが、俺の仕事だ。'], sounds: SOUNDS }),
];

export function introForChar(charId) {
  return INTROS.find(i => i.char === charId);
}

// again: 見たことがあっても出す(dev で確かめるとき)
export function nextIntro(save, now, again = false) {
  return INTROS.find(i => i.start <= now && now < i.end && (again || !save.introsSeen?.includes(i.id)));
}

export function markIntroSeen(save, id) {
  return { ...save, introsSeen: [...(save.introsSeen ?? []), id] };
}
