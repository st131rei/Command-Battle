import { BALANCE } from './balance.js';

const healRatio = 0.10 * BALANCE.healScale;

export const MANAGERS = {
  kamata: {
    id: 'kamata', name: 'かまた', subject: '化学', uses: 2,
    likes: ['ogata', 'yamaguchi', 'naoto'], rage: ['matsumura', 'usukura'],
    trait: { text: '継続ダメージ ×1.25。激怒で敵のまつむら・うすくらの被ダメージ ×1.2', dotMult: 1.25, rageTake: 1.2 },
    skill: { name: '抜き打ち実験', text: '敵全体を40%の確率で1ターン毒にする',
      kind: 'poison', target: 'enemyAll', chance: 0.4, fixedChance: true, turns: 1 },
  },
  okuyama: {
    id: 'okuyama', name: 'おくやま', subject: '古文', uses: 2,
    likes: ['ogata', 'nakata', 'yamaguchi', 'matsumura', 'sugai', 'naoto'],
    trait: { text: '開始時にMPが最大・ターン終了時のMP回復 +8', fullMp: true, mpRegen: 8 },
    skill: { name: 'いとをかし', text: '味方全体の必殺ゲージ +30',
      kind: 'gauge', target: 'allyAll', amount: 30 },
  },
  fujisaki: {
    id: 'fujisaki', name: 'ふじさき', subject: '物理・数学', uses: 2,
    likes: ['kinpara', 'kazuma', 'usukura'],
    trait: { text: '速さ ×1.15・集中 ×1.25', stats: { spd: 1.15, foc: 1.25 } },
    skill: { name: '証明終了', text: '敵1体の防御を必ず2ターン ×0.7',
      kind: 'debuff', target: 'enemy', stat: 'def', mult: 0.7, sure: true, turns: 2 },
  },
  hagiwara: {
    id: 'hagiwara', name: 'はぎわら', subject: '英語', uses: 2,
    likes: ['ogata', 'naoto', 'yamaguchi'],
    trait: { text: '攻撃で与えるダメージ ×1.15', attackMult: 1.15 },
    skill: { name: 'リスニングテスト', text: '敵全体の強化を1つずつ消し、速さを必ず2ターン ×0.8',
      kind: 'debuff', target: 'enemyAll', stat: 'spd', mult: 0.8, sure: true, turns: 2,
      also: [{ kind: 'dispel', target: 'enemyAll' }] },
  },
  hozumi: {
    id: 'hozumi', name: 'ほづみ', subject: '世界史', uses: 2,
    likes: ['nakata', 'matsumura', 'sugai'],
    trait: { text: '受けるダメージ ×0.85', take: 0.85 },
    skill: { name: '歴史は繰り返す', text: '味方全体の攻撃を2ターン ×1.15',
      kind: 'buff', target: 'allyAll', stat: 'atk', mult: 1.15, turns: 2 },
  },
  fukase: {
    id: 'fukase', name: 'ふかせ', subject: '保健', uses: 2, likes: 'all',
    trait: { text: 'ターン終了時に味方全員が最大HPの1%を回復', regen: 0.01 },
    skill: { name: '保健室', text: `味方全体のHPを${+(healRatio * 100).toFixed(2)}%回復する`,
      kind: 'heal', target: 'allyAll', ratio: healRatio },
  },
};

export const MANAGER_IDS = Object.keys(MANAGERS);
export const GACHA_TEACHERS = MANAGER_IDS.filter(id => id !== 'fukase');

export function likes(managerId, friend) {
  const friends = MANAGERS[managerId]?.likes;
  return friends === 'all' || Array.isArray(friends) && friends.includes(friend);
}
