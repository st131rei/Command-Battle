// キャラのテンプレート。友人9人の情報が届いたら、ここを差し替える(工程9)
// skills[0] = 技1(MP 消費なし)、skills[1..2] = 技2・技3、skills[3] = 必殺技
const atk = (name, power, target = 'enemy', mp = 0) => ({ name, kind: 'attack', target, power, mp });

export const CHARACTERS = {
  'p1-sr': {
    id: 'p1-sr', friend: 'p1', name: '仮A', rank: 'SR', element: 'fire',
    base: { hp: 340, mp: 50, atk: 70, def: 60, spd: 110, foc: 40 }, gaugeMax: 80,
    trait: 'firstStrike',
    skills: [
      atk('仮パンチ', 100),
      { name: '仮エール', kind: 'gauge', target: 'ally', amount: 30, mp: 10 },
      { name: '仮ガッツ', kind: 'buff', target: 'allyAll', stat: 'atk', mult: 1.2, turns: 2, mp: 15 },
      atk('仮Aの必殺', 220),
    ],
  },
  'p1-ssr': {
    id: 'p1-ssr', friend: 'p1', name: '仮A', rank: 'SSR', element: 'fire',
    base: { hp: 460, mp: 50, atk: 115, def: 80, spd: 95, foc: 50 }, gaugeMax: 100,
    trait: 'reviveOnce',
    skills: [
      atk('仮パンチ', 100),
      atk('仮ストレート', 150, 'enemy', 10),
      atk('仮なぎ払い', 80, 'enemyAll', 20),
      atk('仮A・真の必殺', 180, 'enemyAll'),
    ],
  },
  'p2-sr': {
    id: 'p2-sr', friend: 'p2', name: '仮B', rank: 'SR', element: 'water',
    base: { hp: 420, mp: 40, atk: 60, def: 95, spd: 60, foc: 30 }, gaugeMax: 80,
    trait: 'poisonImmune',
    skills: [
      atk('仮タックル', 100),
      { name: '仮かばう', kind: 'guard', target: 'self', mp: 5 },
      { name: '仮まもり', kind: 'buff', target: 'ally', stat: 'def', mult: 1.3, turns: 2, mp: 10 },
      atk('仮Bの必殺', 200),
    ],
  },
  'p2-ssr': {
    id: 'p2-ssr', friend: 'p2', name: '仮B', rank: 'SSR', element: 'water',
    base: { hp: 500, mp: 45, atk: 100, def: 110, spd: 70, foc: 40 }, gaugeMax: 100,
    trait: 'counterChance',
    skills: [
      atk('仮タックル', 100),
      { name: '仮かまえ', kind: 'counter', target: 'self', mp: 10 },
      { name: '仮くずし', kind: 'debuff', target: 'enemy', stat: 'def', mult: 0.7, turns: 2, chance: 0.8, mp: 10 },
      atk('仮B・真の必殺', 260),
    ],
  },
  'p3-sr': {
    id: 'p3-sr', friend: 'p3', name: '仮C', rank: 'SR', element: 'wind',
    base: { hp: 320, mp: 60, atk: 75, def: 55, spd: 100, foc: 70 }, gaugeMax: 80,
    trait: 'poisonImmune',
    skills: [
      atk('仮キック', 100),
      { name: '仮どく', kind: 'poison', target: 'enemy', power: 60, chance: 0.7, mp: 10 },
      { name: '仮おうえん', kind: 'gauge', target: 'allyAll', amount: 15, mp: 20 },
      { name: '仮Cの必殺', kind: 'poison', target: 'enemyAll', power: 120, chance: 0.6, mp: 0 },
    ],
  },
  'p3-ssr': {
    id: 'p3-ssr', friend: 'p3', name: '仮C', rank: 'SSR', element: 'wind',
    base: { hp: 400, mp: 50, atk: 120, def: 70, spd: 120, foc: 80 }, gaugeMax: 100,
    trait: 'firstStrike',
    skills: [
      atk('仮キック', 100),
      atk('仮ハイキック', 140, 'enemy', 10),
      { name: '仮かく乱', kind: 'debuff', target: 'enemyAll', stat: 'spd', mult: 0.8, turns: 2, chance: 0.7, mp: 20 },
      atk('仮C・真の必殺', 280),
    ],
  },
};

// 特定の2人(friend 単位)が同じターンに必殺技を撃つと、2発目がこの技に変わる
export const FRIENDSHIPS = [
  { pair: ['p1', 'p2'], skill: atk('仮・友情アタック', 220, 'enemyAll') },
];
