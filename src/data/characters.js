import { BALANCE } from './balance.js';
// キャラのデータ。p1〜p3 は自動テスト用の仮キャラ(hidden: ガチャ・練習の相手に出ない)
// skills[0] = 技1(MP 消費なし)、skills[1..2] = 技2・技3、skills[3] = 必殺技
const atk = (name, power, target = 'enemy', mp = 0, also) => ({ name, kind: 'attack', target, power, mp, ...(also ? { also } : {}) });
// 回復量は BALANCE.healScale を掛けた値(2026-12-13 回復を一律 0.7 倍)
const heal = (name, target, ratio, mp = 0, more = {}) => ({ name, kind: 'heal', target, ratio: Math.round(ratio * BALANCE.healScale * 100) / 100, mp, ...more });
// 攻撃の強化は上がり幅を BALANCE.atkBuffScale 倍にする(今は 1 = そのまま)
const buff = (name, target, stat, mult, mp = 0, turns = 2) => ({ name, kind: 'buff', target, stat,
  mult: stat === 'atk' && mult > 1 ? Math.round((1 + (mult - 1) * BALANCE.atkBuffScale) * 1000) / 1000 : mult, turns, mp });
const debuff = (name, target, stat, mult, chance, mp = 0, turns = 2) => ({ name, kind: 'debuff', target, stat, mult, turns, chance, mp });
const poison = (name, target, chance, mp = 0) => ({ name, kind: 'poison', target, chance, mp });
const guard = (name, mp = 10) => ({ name, kind: 'guard', target: 'self', mp });
const counter = (name, mp = 10) => ({ name, kind: 'counter', target: 'self', mp });
const gauge = (name, target, amount, mp = 0) => ({ name, kind: 'gauge', target, amount, mp });
// 継続ダメージ(毒以外): kind は poison のまま、dot で種類を分ける(BALANCE.dots)
const dot = (name, kind, target, chance, mp = 0, more = {}) => ({ name, kind: 'poison', dot: kind, target, chance, mp, ...more });
// 必ず付く(確率の判定なし)
const sure = s => ({ ...s, sure: true });
const healBlock = (name, target, turns, mp = 0) => ({ name, kind: 'healBlock', target, turns, mp });
const mpGain = (name, target, amount, mp = 0) => ({ name, kind: 'mp', target, amount, mp });
const char = (friend, name, rank, base, gaugeMax, trait, skills) =>
  ({ id: `${friend}-${rank.toLowerCase()}`, friend, name, rank, base, gaugeMax, trait, skills });
// MP は BALANCE.mpScale を掛けた値(2026-12-14 半分に)
const b = (hp, mp, atk, def, spd, foc) => ({ hp, mp: Math.round(mp * BALANCE.mpScale), atk, def, spd, foc });

export const CHARACTERS = {
  'p1-sr': {
    id: 'p1-sr', friend: 'p1', name: '仮A', rank: 'SR', hidden: true,
    base: { hp: 340, mp: 50, atk: 70, def: 60, spd: 110, foc: 40 }, gaugeMax: 80,
    trait: 'tough',
    skills: [
      atk('仮パンチ', 100),
      { name: '仮エール', kind: 'gauge', target: 'ally', amount: 30, mp: 10 },
      { name: '仮ガッツ', kind: 'buff', target: 'allyAll', stat: 'atk', mult: 1.2, turns: 2, mp: 15 },
      atk('仮Aの必殺', 220),
    ],
  },
  'p1-ssr': {
    id: 'p1-ssr', friend: 'p1', name: '仮A', rank: 'SSR', hidden: true,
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
    id: 'p2-sr', friend: 'p2', name: '仮B', rank: 'SR', hidden: true,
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
    id: 'p2-ssr', friend: 'p2', name: '仮B', rank: 'SSR', hidden: true,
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
    id: 'p3-sr', friend: 'p3', name: '仮C', rank: 'SR', hidden: true,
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
    id: 'p3-ssr', friend: 'p3', name: '仮C', rank: 'SSR', hidden: true,
    base: { hp: 400, mp: 50, atk: 120, def: 70, spd: 120, foc: 80 }, gaugeMax: 100,
    trait: 'cleanse',
    skills: [
      atk('仮キック', 100),
      atk('仮ハイキック', 140, 'enemy', 10),
      { name: '仮かく乱', kind: 'debuff', target: 'enemyAll', stat: 'spd', mult: 0.8, turns: 2, chance: 0.7, mp: 20 },
      atk('仮C・真の必殺', 280),
    ],
  },
};

// ── 友人9人(SR は支援寄り、SSR は強い。数値はたたき台) ──
// 必殺ゲージ: SR は 80。SSR は必殺技が強いほど多い(100〜130)
const REAL = [
  // なかた: 守り。体力があって足が速い。コーヒー好き
  char('nakata', 'なかた', 'SR', b(400, 50, 65, 90, 105, 40), 80, 'tough', [
    atk('ショルダータックル', 100),
    guard('かばう'),
    heal('コーヒーブレイク', 'ally', 0.25, 15, { cure: true }),
    atk('エスプレッソ・ショット', 200, 'enemy', 0, [buff('目が冴える', 'self', 'def', 1.3), dot('熱々', 'burn', 'enemy', 0.8)]),
  ]),
  char('nakata', 'なかた', 'SSR', b(540, 60, 110, 105, 100, 50), 110, 'regen', [
    atk('ショルダータックル', 100),
    { ...guard('かばう'), first: true, takeMult: 1.3 },
    dot('カフェインチャージ', 'burn', 'enemy', 1, 15, { sure: true, turns: 3, also: [buff('カフェイン', 'allyAll', 'atk', 1.2)] }),
    atk('ラストオーダー', 180, 'enemyAll', 0, [buff('おかわり自由', 'allyAll', 'def', 1.3), dot('淹れたて', 'burn', 'enemyAll', 0.3)]),
  ]),
  // おがた: タンク。大柄でよく食べる。馬が好き
  char('ogata', 'おがた', 'SR', b(520, 40, 70, 100, 45, 25), 80, 'poisonImmune', [
    atk('体当たり', 100, 'enemy', 0, [dot('食らいつく', 'devour', 'enemy', 0.3)]),
    guard('かばう'),
    heal('つまみ食い', 'self', 0.3, 10),
    atk('いただきます!', 220, 'enemy', 0, [heal('ごちそうさま', 'self', 0.2)]),
  ]),
  char('ogata', 'おがた', 'SSR', b(680, 50, 95, 125, 50, 30), 120, 'reviveOnce', [
    atk('体当たり', 100, 'enemy', 0, [dot('食らいつく', 'devour', 'enemy', 0.3)]),
    { ...guard('かばう'), first: true, takeMult: 1.3 },
    heal('おかわり', 'self', 0.35, 15, { cure: true }),
    atk('食べ放題スタンピード', 170, 'enemyAll', 0, [heal('満腹', 'self', 0.25)]),
  ]),
  // やまぐち: 支援。頭が良い天才。本を読む(速読)
  char('yamaguchi', 'やまぐち', 'SR', b(360, 70, 60, 65, 90, 80), 80, 'cleanse', [
    atk('本の角', 90),
    gauge('速読', 'ally', 30, 10),
    debuff('弱点の分析', 'enemy', 'def', 0.8, 0.9, 15),
    atk('ひらめき', 180, 'enemy', 0, [gauge('知恵のおすそわけ', 'allyAll', 25)]),
  ]),
  char('yamaguchi', 'やまぐち', 'SSR', b(430, 90, 80, 80, 105, 110), 110, 'cleanse', [
    atk('本の角', 90),
    buff('速読', 'allyAll', 'gauge', 1.2, 10, 3),
    { ...debuff('完全攻略', 'enemyAll', 'def', 0.8, 0.8, 20), also: [buff('攻略法', 'allyAll', 'atk', 1.2)] },
    atk('天才の方程式', 160, 'enemyAll', 0, [healBlock('論破', 'enemyAll', 3), buff('冴えわたる', 'allyAll', 'foc', 1.5)]),
  ]),
  // うすくら: トリッキー。物知りで電車好き。科学・物理を使う
  char('usukura', 'うすくら', 'SR', b(360, 70, 75, 60, 85, 70), 80, 'decoy', [
    atk('フラスコ投げ', 100),
    poison('謎の薬品', 'enemy', 0.8, 10),
    debuff('慣性の法則', 'enemy', 'spd', 0.7, 0.85, 15),
    atk('急行列車アタック', 220, 'enemy', 0, [dot('感電', 'shock', 'enemy', 0.8)]),
  ]),
  char('usukura', 'うすくら', 'SSR', b(440, 90, 100, 75, 95, 95), 110, 'decoy', [
    atk('フラスコ投げ', 100),
    poison('化学反応', 'enemyAll', 0.6, 20),
    { name: '作用・反作用', kind: 'reaction', target: 'enemy', ratio: 1.2, mp: 10, last: true },
    atk('超電導リニア', 180, 'enemyAll', 0, [debuff('急ブレーキ', 'enemyAll', 'spd', 0.8, 0.8), dot('放電', 'shock', 'enemyAll', 0.7)]),
  ]),
  // きんぱら: 攻め。格闘家で銃も使う
  char('kinpara', 'きんぱら', 'SR', b(380, 40, 100, 70, 90, 50), 80, 'counterChance', [
    atk('ジャブ', 100),
    atk('ストレート', 150, 'enemy', 10, [dot('打撲', 'bruise', 'enemy', 0.7)]),
    counter('構え'),
    atk('早撃ち', 230),
  ]),
  char('kinpara', 'きんぱら', 'SSR', b(470, 50, 135, 85, 100, 70), 100, 'tough', [
    atk('ジャブ', 100),
    atk('連射', 85, 'enemyAll', 15, [dot('打撲', 'bruise', 'enemyAll', 0.4)]),
    buff('闘気', 'self', 'atk', 1.3, 10),
    atk('零距離射撃', 250, 'enemy', 0, [debuff('風穴', 'enemy', 'def', 0.8, 1)]),
  ]),
  // なおと: トリッキー。背が高くピクルス好き。毒を使う
  char('naoto', 'なおと', 'SR', b(380, 60, 70, 70, 80, 60), 80, 'poisonImmune', [
    atk('ピクルスはたき', 90, 'enemy', 0, [poison('酸っぱい', 'enemy', 0.25)]),
    poison('酢漬けの刑', 'enemy', 0.85, 10),
    debuff('高みの見物', 'enemy', 'atk', 0.8, 0.85, 15),
    atk('特製ピクルス', 150, 'enemyAll', 0, [poison('漬け込み', 'enemyAll', 0.7)]),
  ]),
  char('naoto', 'なおと', 'SSR', b(460, 80, 90, 85, 90, 80), 120, 'poisonImmune', [
    atk('ピクルスはたき', 90, 'enemy', 0, [poison('酸っぱい', 'enemy', 0.3)]),
    poison('酢の霧', 'enemyAll', 0.7, 20),
    atk('長い腕', 140, 'enemy', 10),
    atk('熟成ピクルス地獄', 170, 'enemyAll', 0, [poison('漬け込み', 'enemyAll', 0.9)]),
  ]),
  // すがい: 攻め。サッカーが得意。キック
  char('sugai', 'すがい', 'SR', b(370, 40, 95, 60, 110, 55), 80, 'tough', [
    atk('キック', 100),
    atk('スライディング', 130, 'enemy', 10, [debuff('転倒', 'enemy', 'spd', 0.8, 0.8)]),
    buff('声出し', 'allyAll', 'atk', 1.15, 15),
    atk('ボレーシュート', 230),
  ]),
  char('sugai', 'すがい', 'SSR', b(450, 50, 130, 75, 125, 70), 110, 'tough', [
    atk('キック', 100),
    atk('ドリブル突破', 150, 'enemy', 10),
    buff('声出し', 'allyAll', 'atk', 1.2, 15),
    atk('ハットトリック', 190, 'enemyAll'),
  ]),
  // かずま: 支援。医者。たまに変なことを言う。治癒
  char('kazuma', 'かずま', 'SR', b(350, 80, 60, 75, 75, 60), 80, 'regen', [
    atk('メス', 90),
    heal('応急処置', 'ally', 0.3, 20, { cure: true }),
    debuff('謎の名言', 'enemy', 'atk', 0.8, 0.8, 15),
    heal('集中治療', 'allyAll', 0.25, 0, { cure: true }),
  ]),
  char('kazuma', 'かずま', 'SSR', b(450, 100, 75, 90, 85, 80), 130, 'regen', [
    atk('メス', 90),
    heal('手術', 'ally', 0.38, 15, { cure: true }),
    heal('往診', 'allyAll', 0.16, 25),
    heal('ゴッドハンド', 'allyAll', 0.42, 0, { cure: true, also: [buff('健康第一', 'allyAll', 'def', 1.2)] }),
  ]),
  // まつむら: バランサー。屈強で中国拳法。ブドウジュース好き
  char('matsumura', 'まつむら', 'SR', b(430, 50, 85, 85, 80, 50), 80, 'reviveOnce', [
    atk('掌底', 100),
    heal('グレープジュース', 'self', 0.25, 10, { cure: true, also: [buff('ポリフェノール', 'self', 'atk', 1.2)] }),
    counter('化勁'),
    atk('ブドウ拳', 210, 'enemy', 0, [heal('一服', 'self', 0.15)]),
  ]),
  char('matsumura', 'まつむら', 'SSR', b(520, 60, 115, 105, 90, 65), 120, 'reviveOnce', [
    atk('掌底', 100),
    counter('化勁'),
    heal('グレープ乾杯', 'allyAll', 0.12, 20, { cure: true, also: [buff('乾杯!', 'allyAll', 'atk', 1.15)] }),
    atk('紫電葡萄拳', 170, 'enemyAll', 0, [heal('ブドウの力', 'allyAll', 0.1)]),
  ]),
];
// 友人ごとの2つ目の特性(SR・SSR 共通)
const PERK = { ogata: 'anchor', matsumura: 'anchor', naoto: 'holyLight', kinpara: 'holyLight', usukura: 'holyLight', nakata: 'small', yamaguchi: 'small', sugai: 'mpRegen', kazuma: 'mpRegen' };
for (const c of REAL) CHARACTERS[c.id] = { ...c, trait2: PERK[c.friend] };

// 遊べるキャラ(仮キャラを除く)。ガチャ・練習の相手はここから
export const playableIds = () => Object.values(CHARACTERS).filter(c => !c.hidden).map(c => c.id);

// 特定の2人(friend 単位)が同じターンに必殺技を撃つと、2発目がこの技に変わる
export const FRIENDSHIPS = [
  { pair: ['p1', 'p2'], skill: atk('仮・友情アタック', 220, 'enemyAll') },   // テスト用(先頭に置く)
  { pair: ['nakata', 'yamaguchi'], skill: atk('朝カフェ勉強会', 200, 'enemyAll', 0, [buff('冴えた頭', 'allyAll', 'spd', 1.2), gauge('予習済み', 'allyAll', 20)]), synergy: { text: '味方全体の必殺ゲージ +30', also: [gauge('相乗・予習', 'allyAll', 30)] } },
  { pair: ['ogata', 'usukura'], skill: atk('満腹エネルギー変換', 230, 'enemyAll', 0, [heal('カロリー還元', 'allyAll', 0.2)]), synergy: { text: '敵全体をやけど3ターン', also: [dot('相乗・燃焼', 'burn', 'enemyAll', 1, 0, { sure: true, turns: 3 })] } },
  { pair: ['kinpara', 'kazuma'], skill: atk('殴って治す', 260, 'enemy', 0, [heal('アフターケア', 'allyAll', 0.25, 0, { cure: true })]), synergy: { text: '敵1体の防御 ×0.7', also: [sure(debuff('相乗・急所', 'enemy', 'def', 0.7, 1))] } },
  { pair: ['naoto', 'sugai'], skill: atk('ピクルス・シュート', 220, 'enemyAll', 0, [poison('酢まみれ', 'enemyAll', 0.9)]), synergy: { text: '敵全体の攻撃 ×0.8', also: [sure(debuff('相乗・すっぱい', 'enemyAll', 'atk', 0.8, 1))] } },
  { pair: ['matsumura', 'nakata'], skill: atk('グレープ&コーヒー', 200, 'enemyAll', 0, [buff('目覚めの一杯', 'allyAll', 'atk', 1.2)]), synergy: { text: 'ダメージ ×1.3', mult: 1.3 } },
  { pair: ['matsumura', 'ogata'], skill: atk('食い倒れ拳法', 240, 'enemyAll', 0, [heal('腹ごしらえ', 'allyAll', 0.15)]), synergy: { text: '味方全体の防御 ×1.3', also: [buff('相乗・満腹', 'allyAll', 'def', 1.3)] } },
  { pair: ['matsumura', 'kinpara'], skill: atk('双龍拳', 280, 'enemy', 0, [debuff('骨砕き', 'enemy', 'def', 0.7, 1)]), synergy: { text: 'ダメージ ×1.4', mult: 1.4 } },
  { pair: ['matsumura', 'kazuma'], skill: heal('ポリフェノール療法', 'allyAll', 0.3, 0, { cure: true, also: [buff('血行促進', 'allyAll', 'def', 1.2)] }), synergy: { text: '味方全体の MP +20', also: [mpGain('相乗・血行', 'allyAll', 20)] } },
  { pair: ['kazuma', 'yamaguchi'], skill: heal('臨床研究', 'allyAll', 0.4, 0, { cure: true, also: [buff('論文どおり', 'allyAll', 'foc', 1.3)] }), synergy: { text: '味方全体の攻撃 ×1.2', also: [buff('相乗・処方', 'allyAll', 'atk', 1.2)] } },
  { pair: ['usukura', 'naoto'], skill: { ...poison('酢酸の化学反応', 'enemyAll', 1, 0), also: [debuff('ただれ', 'enemyAll', 'def', 0.75, 1)] }, synergy: { text: '敵全体を電気3ターン', also: [dot('相乗・電解', 'shock', 'enemyAll', 1, 0, { sure: true, turns: 3 })] } },
  { pair: ['sugai', 'kinpara'], skill: atk('シュート&ショット', 230, 'enemyAll'), synergy: { text: '敵全体の速さ ×0.7', also: [sure(debuff('相乗・翻弄', 'enemyAll', 'spd', 0.7, 1))] } },
  { pair: ['ogata', 'nakata'], skill: heal('食後のコーヒー', 'allyAll', 0.35, 0, { also: [buff('腹八分目', 'allyAll', 'def', 1.25)] }), synergy: { text: '味方全体の必殺ゲージ +20', also: [gauge('相乗・食後', 'allyAll', 20)] } },
  { pair: ['yamaguchi', 'usukura'], skill: atk('理論と実験', 230, 'enemyAll', 0, [debuff('想定外', 'enemyAll', 'spd', 0.8, 0.9)]), synergy: { text: '敵全体に回復無効化2ターン', also: [healBlock('相乗・論証', 'enemyAll', 2)] } },
];
