import { BALANCE } from './balance.js';
// キャラのデータ。p1〜p3 は自動テスト用の仮キャラ(hidden: ガチャ・練習の相手に出ない)
// skills[0] = 技1(MP 消費なし)、skills[1..2] = 技2・技3、skills[3] = 必殺技
const atk = (name, power, target = 'enemy', mp = 0, also) => ({ name, kind: 'attack', target, power, mp, ...(also ? { also } : {}) });
// 回復量は BALANCE.healScale を掛けた値(2026-12-13 回復を一律 0.7 倍)
const heal = (name, target, ratio, mp = 0, more = {}) => ({ name, kind: 'heal', target, ratio: Math.round(ratio * BALANCE.healScale * 100) / 100, mp, ...more });
// 攻撃の強化は上がり幅を BALANCE.atkBuffScale 倍にする(今は 1 = そのまま)
const buff = (name, target, stat, mult, mp = 0, turns = 2) => ({ name, kind: 'buff', target, stat,
  mult: stat === 'atk' && mult > 1 ? Math.round((1 + (mult - 1) * BALANCE.atkBuffScale) * 1000) / 1000 : mult, turns, mp });
// 被ダメ軽減(2027-01-03): 受けるダメージを mult 倍(1 未満)。強化として扱う(強化解除・プレゼントの対象)
const cut = (name, target, mult, mp = 0, turns = 2) => ({ name, kind: 'buff', target, stat: 'cut', mult, turns, mp });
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
// 連携ボーナス: 同じターンに同じチームの2人以上が必殺技を撃つと、その必殺技に追加効果が付く(必殺技だけに書く)
const combo = (skill, text, ...also) => ({ ...skill, combo: { text, also } });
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
      combo(atk('仮A・真の必殺', 180, 'enemyAll'), '敵全体の防御 ×0.8', sure(debuff('仮・連携', 'enemyAll', 'def', 0.8, 1))),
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
    combo(atk('エスプレッソ・ショット', 200, 'enemy', 0, [buff('目が冴える', 'self', 'def', 1.3), dot('熱々', 'burn', 'enemy', 0.8)]), '味方全体の防御 ×1.2', buff('おもてなし', 'allyAll', 'def', 1.2)),
  ]),
  char('nakata', 'なかた', 'SSR', b(540, 60, 110, 105, 100, 50), 110, 'regen', [
    atk('ショルダータックル', 100),
    { ...guard('かばう'), first: true, takeMult: 1.3 },
    dot('カフェインチャージ', 'burn', 'enemy', 1, 15, { sure: true, turns: 3, caffeine: true, also: [buff('カフェイン', 'allyAll', 'atk', 1.2)] }),
    combo(atk('ラストオーダー', 180, 'enemyAll', 0, [buff('おかわり自由', 'allyAll', 'def', 1.3), dot('淹れたて', 'burn', 'enemyAll', 0.3)]), '味方全体の必殺ゲージ +20', gauge('閉店後のまかない', 'allyAll', 20)),
  ]),
  // おがた: タンク。大柄でよく食べる。馬が好き
  char('ogata', 'おがた', 'SR', b(520, 40, 70, 100, 45, 25), 80, 'poisonImmune', [
    atk('体当たり', 100, 'enemy', 0, [dot('食らいつく', 'devour', 'enemy', 0.3)]),
    guard('かばう'),
    heal('つまみ食い', 'self', 0.3, 10),
    combo(atk('いただきます!', 220, 'enemy', 0, [heal('ごちそうさま', 'self', 0.2)]), '味方全体の HP 回復', heal('おすそわけ', 'allyAll', 0.15)),
  ]),
  char('ogata', 'おがた', 'SSR', b(680, 50, 95, 125, 50, 30), 120, 'reviveOnce', [
    atk('体当たり', 100, 'enemy', 0, [dot('食らいつく', 'devour', 'enemy', 0.3)]),
    { ...guard('死ぬ気でかばう'), first: true, takeMult: 1.2, wide: true },
    heal('おかわり', 'self', 0.35, 15, { cure: true }),
    combo(atk('食べ放題スタンピード', 170, 'enemyAll', 0, [heal('満腹', 'self', 0.25), dot('食べ放題', 'devour', 'enemyAll', 1, 0, { sure: true, turns: 1 })]), '味方全体の防御 ×1.25', buff('大盛りの壁', 'allyAll', 'def', 1.25)),
  ]),
  // やまぐち: 支援。頭が良い天才。本を読む(速読)
  char('yamaguchi', 'やまぐち', 'SR', b(360, 70, 60, 65, 90, 80), 80, 'prepared', [
    atk('本の角', 90),
    gauge('速読', 'ally', 30, 10),
    debuff('弱点の分析', 'enemy', 'def', 0.8, 0.9, 15),
    combo(atk('ひらめき', 180, 'enemy', 0, [gauge('知恵のおすそわけ', 'allyAll', 25)]), '味方全体の必殺ゲージ +15', gauge('ノート共有', 'allyAll', 15)),
  ]),
  char('yamaguchi', 'やまぐち', 'SSR', b(430, 90, 80, 80, 105, 110), 110, 'prepared', [
    atk('本の角', 90),
    buff('速読', 'allyAll', 'gauge', 1.2, 10, 3),
    { ...debuff('完全攻略', 'enemyAll', 'def', 0.8, 0.8, 20), also: [buff('攻略法', 'allyAll', 'atk', 1.2)] },
    combo(atk('天才の方程式', 160, 'enemyAll', 0, [healBlock('論破', 'enemyAll', 2), buff('冴えわたる', 'allyAll', 'foc', 1.5)]), '敵全体の防御 ×0.8', sure(debuff('証明終了', 'enemyAll', 'def', 0.8, 1))),
  ]),
  // うすくら: トリッキー。物知りで電車好き。科学・物理を使う
  char('usukura', 'うすくら', 'SR', b(360, 70, 75, 60, 85, 70), 80, 'transfer', [
    atk('フラスコ投げ', 100),
    poison('謎の薬品', 'enemy', 0.8, 10),
    debuff('慣性の法則', 'enemy', 'spd', 0.7, 0.85, 15),
    combo(atk('急行列車アタック', 220, 'enemy', 0, [dot('感電', 'shock', 'enemy', 0.8)]), '劇薬(敵1体の継続ダメージが1ターン長く続く)', { name: '劇薬', kind: 'extendDots', target: 'enemy', amount: 1, mp: 0 }),
  ]),
  char('usukura', 'うすくら', 'SSR', b(440, 90, 100, 75, 95, 95), 110, 'transfer', [
    atk('フラスコ投げ', 100),
    poison('化学反応', 'enemyAll', 0.6, 20),
    { name: '触媒', kind: 'catalyst', target: 'enemy', mp: 25 },
    combo(atk('超電導リニア', 180, 'enemyAll', 0, [debuff('急ブレーキ', 'enemyAll', 'spd', 0.8, 0.8), dot('放電', 'shock', 'enemyAll', 0.7)]), '劇薬(敵全体の継続ダメージが1ターン長く続く)', { name: '劇薬', kind: 'extendDots', target: 'enemyAll', amount: 1, mp: 0 }),
  ]),
  // きんぱら: 攻め。格闘家で銃も使う
  char('kinpara', 'きんぱら', 'SR', b(380, 40, 100, 70, 90, 50), 80, 'counterChance', [
    atk('ジャブ', 100),
    atk('ストレート', 150, 'enemy', 10, [dot('打撲', 'bruise', 'enemy', 0.7)]),
    counter('構え'),
    combo(atk('早撃ち', 230), '敵1体の防御 ×0.8', sure(debuff('急所撃ち', 'enemy', 'def', 0.8, 1))),
  ]),
  char('kinpara', 'きんぱら', 'SSR', b(470, 50, 135, 85, 100, 70), 100, 'tough', [
    atk('ジャブ', 100),
    atk('連射', 85, 'enemyAll', 15, [dot('打撲', 'bruise', 'enemyAll', 0.4)]),
    buff('闘気', 'self', 'atk', 1.3, 10),
    combo(atk('零距離射撃', 250, 'enemy', 0, [debuff('風穴', 'enemy', 'def', 0.8, 1)]), '敵1体を打撲3ターン(必ず)', dot('追い撃ち', 'bruise', 'enemy', 1, 0, { sure: true, turns: 3 })),
  ]),
  // なおと: トリッキー。背が高くピクルス好き。毒を使う
  char('naoto', 'なおと', 'SR', b(380, 60, 70, 70, 80, 60), 80, 'poisonImmune', [
    atk('ピクルスはたき', 90, 'enemy', 0, [poison('酸っぱい', 'enemy', 0.25)]),
    poison('酢漬けの刑', 'enemy', 0.85, 10),
    debuff('高みの見物', 'enemy', 'atk', 0.8, 0.85, 15),
    combo(atk('特製ピクルス', 150, 'enemyAll', 0, [poison('漬け込み', 'enemyAll', 0.7)]), '敵全体の攻撃 ×0.85', sure(debuff('酸っぱい顔', 'enemyAll', 'atk', 0.85, 1))),
  ]),
  char('naoto', 'なおと', 'SSR', b(460, 80, 90, 85, 90, 80), 120, 'poisonImmune', [
    atk('ピクルスはたき', 90, 'enemy', 0, [poison('酸っぱい', 'enemy', 0.3)]),
    poison('酢の霧', 'enemyAll', 0.7, 20),
    atk('長い腕', 140, 'enemy', 10),
    combo(atk('熟成ピクルス地獄', 170, 'enemyAll', 0, [poison('漬け込み', 'enemyAll', 0.9)]), '敵全体に回復無効化2ターン', healBlock('酢の後味', 'enemyAll', 2)),
  ]),
  // すがい: 攻め。サッカーが得意。キック
  char('sugai', 'すがい', 'SR', b(370, 40, 95, 60, 110, 55), 80, 'tough', [
    atk('キック', 100),
    atk('スライディング', 130, 'enemy', 10, [debuff('転倒', 'enemy', 'spd', 0.8, 0.8)]),
    buff('声出し', 'allyAll', 'atk', 1.15, 15),
    combo(atk('ボレーシュート', 230), '味方全体の攻撃 ×1.15', buff('ナイスパス', 'allyAll', 'atk', 1.15)),
  ]),
  char('sugai', 'すがい', 'SSR', b(450, 50, 130, 75, 125, 70), 110, 'tough', [
    atk('キック', 100),
    atk('ドリブル突破', 150, 'enemy', 10),
    buff('声出し', 'allyAll', 'atk', 1.2, 15),
    combo(atk('ハットトリック', 190, 'enemyAll'), '味方全体の速さ ×1.2', buff('カウンター攻撃', 'allyAll', 'spd', 1.2)),
  ]),
  // かずま: 支援。医者。たまに変なことを言う。治癒
  char('kazuma', 'かずま', 'SR', b(350, 80, 60, 75, 75, 60), 80, 'regen', [
    atk('メス', 90),
    heal('応急処置', 'ally', 0.3, 20, { cure: true }),
    debuff('謎の名言', 'enemy', 'atk', 0.8, 0.8, 15),
    combo(heal('集中治療', 'allyAll', 0.25, 0, { cure: true }), '味方全体の MP +15', mpGain('点滴', 'allyAll', 15)),
  ]),
  char('kazuma', 'かずま', 'SSR', b(450, 100, 75, 90, 85, 80), 130, 'regen', [
    atk('メス', 90),
    heal('手術', 'ally', 0.38, 15, { cure: true }),
    heal('往診', 'allyAll', 0.16, 25),
    combo(heal('ゴッドハンド', 'allyAll', 0.42, 0, { cure: true, also: [buff('健康第一', 'allyAll', 'def', 1.2)] }), '味方全体の MP +20', mpGain('栄養ドリンク', 'allyAll', 20)),
  ]),
  // まつむら: バランサー。屈強で中国拳法。ブドウジュース好き
  char('matsumura', 'まつむら', 'SR', b(430, 50, 85, 85, 80, 50), 80, 'reviveOnce', [
    atk('掌底', 100),
    heal('グレープジュース', 'self', 0.25, 10, { cure: true, also: [buff('ポリフェノール', 'self', 'atk', 1.2)] }),
    counter('化勁'),
    combo(atk('ブドウ拳', 210, 'enemy', 0, [heal('一服', 'self', 0.15)]), '味方全体の防御 ×1.15', buff('功夫の構え', 'allyAll', 'def', 1.15)),
  ]),
  char('matsumura', 'まつむら', 'SSR', b(520, 60, 115, 105, 90, 65), 120, 'reviveOnce', [
    atk('掌底', 100),
    { ...atk('発勁', 130, 'enemy', 15), pierce: true },
    heal('グレープ乾杯', 'allyAll', 0.12, 20, { soften: true, also: [buff('乾杯!', 'allyAll', 'atk', 1.15)] }),
    combo(atk('紫電葡萄拳', 170, 'enemyAll', 0, [heal('ブドウの力', 'allyAll', 0.1)]), '味方全体の攻撃 ×1.2', buff('ブドウの宴', 'allyAll', 'atk', 1.2)),
  ]),
];
// 友人ごとの2つ目の特性(SR・SSR 共通)
const PERK = { ogata: 'anchor', matsumura: 'anchor', naoto: 'holyLight', kinpara: 'holyLight', usukura: 'holyLight', nakata: 'small', yamaguchi: 'small', sugai: 'mpRegen', kazuma: 'mpRegen' };
// 属性(2026-12-15 ユーザー了承の表。技の中身から決めた。SR・SSR 共通)。育成画面に出す
export const ROLES = ['attack', 'disrupt', 'support', 'defense', 'heal'];
export const ROLE_NAMES = { attack: '攻撃', disrupt: '妨害', support: '支援', defense: '防御', heal: '回復' };
const ROLE = { nakata: 'defense', ogata: 'defense', matsumura: 'defense', yamaguchi: 'support', sugai: 'support', usukura: 'disrupt', naoto: 'disrupt', kinpara: 'attack', kazuma: 'heal' };
for (const c of REAL) CHARACTERS[c.id] = { ...c, trait2: PERK[c.friend], role: ROLE[c.friend] };

// ── 限定キャラ(2026-12-16 イベント「ウィンターカップ」w1) ──
// 友人は既存と同じ(同じ編成に入れられない)。variant = 二つ名、limited = イベントの id(恒常ガチャ・CPU のランダムな相手に出ない)
// voice = バトルの声のフォルダ(assets/voice/<voice>/)。限定キャラは別の声(2026-12-17 ユーザー指示)
const limited = (evId, variant, role, c) => ({ ...c, id: `${c.id}-${evId}`, variant, limited: evId, trait2: PERK[c.friend], role, voice: `${c.friend}-${evId}` });
const lottery = odds => ({ name: '年賀くじ', kind: 'lottery', target: 'allyAll', mp: 0, odds });
const LIMITED = [
  { ...limited('bb', '1番セカンド', 'attack', char('yamaguchi', 'やまぐち', 'SSR', b(630, 60, 128, 105, 120, 82), 120, 'speedStar', [
    { ...atk('盗塁', 100), stealOne: true },
    { ...atk('壁当て', 100, 'enemy', 10), wall: true },
    { name: 'ファインプレー', kind: 'finePlay', target: 'ally', mp: 20, first: true },
    combo({ ...atk('逆転満塁ホームラン', 180, 'enemyAll'), homeRun: true }, '味方全体の攻撃 ×1.2', buff('ベンチ総立ち', 'allyAll', 'atk', 1.2)),
  ])), voice: 'yamaguchi', trait2: 'fielder', spec: [
    { h: '盗塁の受け手', p: ['強化を渡すのは、自分以外で生きている味方のうち、強化・弱体を含めて攻撃が最も高い人。同じなら並び順で先の人。その人がこのターンにもう動いていたら、残りターンが1つ増える。ほかに味方がいなければ自分。強化がないときに上げる攻撃は重ねがけできる。'] },
    { h: 'スピードスター', p: ['かばう・ファインプレーなど、もともと先に動く技よりは後になる。ファインプレーを選んだターンは発動しない。'] },
    { h: '壁当ての攻撃回数', p: [`前のターンに受けた敵の攻撃のヒット数＋1回、最大${BALANCE.wallMaxHits}回。1ターン目は1回。継続ダメージは数えない。`] },
    { h: 'ファインプレーの回数制限', p: [`1試合に${BALANCE.finePlayLimit}回まで。自分も選べる。継続ダメージと状態異常はそのまま受ける。`] },
  ] },
  { ...limited('bd', '非番の自衛官', 'disrupt', char('kinpara', 'きんぱら', 'SSR', b(460, 70, 110, 80, 100, 80), 120, 'tough', [
    { ...atk('閃光弾', 80, 'enemyAll', 15), spots: 1 },
    { name: 'BAN', kind: 'ban', target: 'enemy', mp: 20, spots: 2 },
    { ...atk('狙撃', 150, 'enemy', 15), spotBonus: 30 },
    { ...atk('制圧射撃', 80, 'enemyAll'), spots: 1, perSpot: true,
      combo: { text: '制圧射撃で付ける索敵が2個になる', also: [], patch: { spots: 2 } } },
  ])), spec: [
    { at: 'concept', h: '索敵', p: [
      `1個につき集中と防御×${BALANCE.spot.mult}。味方全員の攻撃に効く。各${BALANCE.spot.turns}ターン、最大${BALANCE.spot.max}個。上限では残りが最短の1個を更新する。`,
      '強化解除・治療・受取拒否・プレゼント・乗り換え上手の影響を受けない。蘇生すると消える。',
    ] },
    { at: 'concept', h: 'BANで封じる技', p: [`必殺技以外から選んだ技を${BALANCE.banTurns}ターン封じる。選択済みなら、MPを使わず通常攻撃になる。重ねると上書きする。`,
      '同じターンにまて→取ってこい!などで技が替わっても、選んだ技を封じる。相手が先に倒れて別の敵に当たったときは、その敵の技から自動で選ぶ。'] },
  ] },
  { ...limited('dog', 'ドッグトレーナー', 'attack', char('matsumura', 'まつむら', 'SSR', b(540, 60, 126, 86, 108, 54), 120, 'loyalDog', [
    { ...atk('マーキング', 100), mark: true },
    { name: 'まて', kind: 'stay', target: 'self', mp: 15, needsDog: true },
    { name: '遠吠え', kind: 'mpDrain', target: 'enemyAll', amount: 10, mp: 15,
      also: [debuff('遠吠え', 'enemyAll', 'atk', 0.7, 0.7)] },
    { ...atk('ゴールデンタイム', 60, 'enemyAll'), hits: 3, markOnCrit: BALANCE.dog.markTurns, dogHit: true, needsDog: true,
      combo: { text: 'ゴールデンタイムで付けるマーキングを7ターンに延長', also: [], patch: { markOnCrit: 7 } } },
  ])),
    dog: { name: 'アレン' },
    rageTrait: 'fury',   // 逆鱗モードの特性。忠犬と入れ替わる(アンカーはそのまま)
    // まてを使った次のターン・まてを3回重ねた後の技2(2026-12-25 ユーザー指示)
    fetchSkill: { ...atk('取ってこい!', 150, 'enemy', 20), markFirst: true, needsDog: true },   // 先にマーキングを付けてから1ヒット(2026-12-26)
    rageSkills: [
      atk('怒りの掌底', 130),
      { ...atk('リベンジ', 200, 'enemy', 15), keepsake: true },
      atk('咆哮', 120, 'enemyAll', 20, [{ name: '咆哮', kind: 'mpDrain', target: 'enemyAll', amount: 10, mp: 0 }]),   // 2026-12-25 ユーザー指示
      atk('逆鱗', 400),
    ],
    // 仕様のタブ(2026-12-25 並べ方): at 'concept' = 最初に出す仕組み、'rage' = 逆鱗モードの説明(逆鱗の技の前)、無し = 最後の細かい決まり
    spec: [
      { at: 'concept', h: 'アレン', p: ['最大HPはまつむらの60%。威力のある単体攻撃で狙え、全体攻撃も受ける。状態異常は無効。味方全体の回復で回復する。まつむらが戦闘不能になると、アレンも戦線離脱する。かばうはアレンへの単体攻撃を、死ぬ気でかばうは全体攻撃もかばう。', 'アレンの防御はまつむらのもとの防御で、まつむらにかかった強化・弱体・索敵の影響を受けない。'] },
      { at: 'concept', h: 'マーキングと追撃', p: [`マーキングは${BALANCE.dog.markTurns}ターンずつ重なる。マーキングした敵に味方の攻撃が当たると、マーキングの数だけアレンが威力${BALANCE.dog.chasePower}で追撃する。全体攻撃と必殺技は、当て終わってからまとめて追撃する。追撃はマーキングのある敵全員に同時に入る。必殺技の追撃は、当たった敵ごとにマーキングの数だけ。かばわれたときは、受けたキャラのマーキングで追撃する。追撃とゴールデンタイムのアレンの攻撃には、まての倍率が乗る。追撃は単体攻撃なので、かばう・死ぬ気でかばうで代わりに受けられ、かばったキャラの受けるダメージの倍率も掛かる。反撃は起きない。`] },
      { at: 'rage', h: '逆鱗モード', p: ['アレンが戦闘不能になると逆鱗モードになり、技が次の4つに、特性が怒髪天とアンカーに入れ替わる。残ったマーキングは消えない残り香になり、リベンジの威力が残り香ごとに1.2倍になる。逆鱗モードのあいだはマーキングを付けられない。'] },
      { h: '追撃が起きない攻撃', p: ['追加効果、反撃、荷物、受取拒否、継続ダメージ、追撃。聖なる光の2回目は追撃する。'] },
      { h: 'ゴールデンタイムの攻撃', p: ['アレンの攻撃なので反撃は起きず、まての倍率が乗る。全体攻撃なので、死ぬ気でかばうだけがかばう(敵のアレンへの分も)。アンカーで最後に撃つと1.5倍。アレンが戦闘不能だと使えず、途中で戦闘不能になると残りの攻撃と追撃は撃たない。'] },
    ],
  },
  { ...limited('post', '郵便屋さん', 'attack', char('ogata', 'おがた', 'SSR', b(650, 60, 120, 115, 75, 30), 120, 'redeliver', [
    atk('郵便バイク', 120, 'enemy', 0, [buff('郵便バイク', 'self', 'atk', 1.2)]),
    { name: '時間指定便', kind: 'parcel', target: 'enemy', mp: 15, powers: { 1: 200, 2: 280, 3: 400 } },
    { name: '受取拒否', kind: 'refuse', target: 'enemy', mp: 15, ratio: 0.5 },
    combo(atk('年賀状、全員分!', 160, 'enemyAll', 0, [lottery([0.1, 0.3, 0.6])]), 'お年玉で全員2等以上', lottery([0.1, 0.9, 0])),
  ])), voice: 'ogata', spec: [
    { h: '荷物が届くタイミング', p: [
      '1ターン後なら次のターンの終わり。継続ダメージや強化・弱体の残りターンを減らす処理より先に届く。同じ敵に何個でも送れる。',
      '届いた時点のおがたの攻撃と相手の防御で計算。乱数・会心・そのターンのサドンデス倍率が有効。郵便バイクを続けて使うと攻撃は1.44倍になる。',
      'かばう・反撃・アンカーは無効。被弾と撃破のゲージは通常どおり増える。宛先が倒れると荷物は消え、おがたが倒れると再配達で残りがすべて届く。',
    ] },
    { h: '受取拒否で返すもの', p: [
      'このターンに技を使うまでに攻撃で受けた合計の50%。アンカーで最後に動くと75%。防御・乱数・会心は無効。サドンデス・深層の補正・ダメージ軽減はかけ直さない。かばうは有効で、かばったキャラの受けるダメージの倍率も掛かる。反撃は返すダメージがあるときだけ起きる。',
      '弱体・回復無効・継続ダメージは残りターンのまま必ず移す。毒無効の敵には毒は移らず消える。食撃で回復するのはおがたになる。',
    ] },
    { h: '年賀くじの確率', p: [
      '生きている味方が1人ずつ引く。1等は10%、2等は30%、3等は60%。連携のお年玉では1等が10%、2等が90%。',
      '2等の攻撃強化は、このターンにまだ動いていない味方の攻撃にも効く。',
    ] },
  ] },
  // なおと SSR〈バースデーボーイ〉: 誕生日記念。全員に配る(2026-12-20)
  { ...limited('bd', 'バースデーボーイ', 'support', char('naoto', 'なおと', 'SSR', b(600, 100, 70, 110, 95, 60), 150, 'blessing', [   // 2027-01-02: 毒・電気の強化で勝率が下がったので HP520→600・防御95→110・速さ85→95
    atk('クラッカー', 80, 'enemy', 0, [{ name: '強化解除', kind: 'dispel', target: 'enemy', mp: 0 }]),
    heal('ピクルスケーキ', 'allyAll', 0.15 / BALANCE.healScale, 25, {   // 2026-12-26: 10%・MP30 → 15%・MP25(勝率46%→55%)
      also: [mpGain('ピクルスケーキ', 'allyAll', 10)] }),
    { name: 'プレゼント', kind: 'stealBuffs', target: 'enemy', mp: 30 },
    // 誰も倒れていなければ、味方全員の攻撃・防御・速さ・集中を2ターン1.2倍(2026-12-26 ユーザー指示)
    { name: '祝い済みな音', kind: 'revive', target: 'allyDown', ratio: 0.3, mp: 0,
      fallback: { ...buff('祝い済みな音', 'allyAll', 'atk', 1.2), also: ['def', 'spd', 'foc'].map(s => buff('祝い済みな音', 'allyAll', s, 1.2)) } },
  ])), voice: 'naoto' },
  // かずま SSR〈バースデードクター〉: 誕生日記念(2027-01-03)。回復はせず、守りと攻撃ダウンで支える。声はかずまと同じ
  // 2027-01-03 自動対戦で調整: HP500・攻撃75・防御95・ゲージ150 では勝率42〜46% → ステータスとゲージは下の値。被ダメ軽減は重ねがけできるので ×0.85/0.9
  { ...limited('bd', 'バースデードクター', 'support', char('kazuma', 'かずま', 'SSR', b(600, 100, 100, 110, 90, 90), 120, 'rounds', [
    atk('聴診器', 90, 'enemy', 0, [debuff('聴診器', 'enemy', 'atk', 0.85, 0.5)]),
    { ...buff('ギプス', 'ally', 'def', 1.3, 15, 3), also: [cut('ギプス', 'ally', 0.85, 0, 3)] },
    buff('カンファレンス', 'allyAll', 'foc', 1.3, 20),
    combo({ ...sure(debuff('ドクターストップ', 'enemyAll', 'atk', 0.75, 1, 0, 3)), also: [{ name: 'ドクターストップ', kind: 'mpDrain', target: 'enemyAll', amount: 15, mp: 0 }] },
      '味方全体の被ダメ ×0.9', cut('チーム医療', 'allyAll', 0.9)),
  ])), voice: 'kazuma' },
  // すがい SSR〈冬の選手権〉: キャプテン。味方に繋ぐ攻撃型
  limited('w1', '冬の選手権', 'support', char('sugai', 'すがい', 'SSR', b(520, 50, 140, 95, 125, 75), 110, 'tough', [
    atk('キック', 120),
    atk('ロングシュート', 180, 'enemy', 15, [gauge('スルーパス', 'self', 20)]),
    buff('キャプテンマーク', 'allyAll', 'atk', 1.2, 15),
    combo(atk('ゴールデンゴール', 330), '味方全体の必殺ゲージ +15', gauge('歓喜の輪', 'allyAll', 15)),
  ])),
  // きんぱら SR〈応援団長〉: 声で味方を守る支援型
  limited('w1', '応援団長', 'support', char('kinpara', 'きんぱら', 'SR', b(440, 50, 95, 85, 85, 50), 80, 'counterChance', [
    atk('正拳', 100),
    buff('押忍!', 'allyAll', 'def', 1.2, 15),
    debuff('威嚇射撃', 'enemyAll', 'atk', 0.85, 0.7, 15),
    combo(heal('フレー!フレー!', 'allyAll', 0.12, 0, { also: [buff('応援', 'allyAll', 'atk', 1.25)] }), '敵全体の防御 ×0.85', sure(debuff('気迫', 'enemyAll', 'def', 0.85, 1))),
  ])),
];
// 未公開の限定は戦闘用にIDで参照できるが、素材が揃うまで一覧には出さない。
for (const c of LIMITED) {
  if (c.unreleased) Object.defineProperty(CHARACTERS, c.id, { value: c, configurable: true, writable: true });
  else CHARACTERS[c.id] = c;
}
// バトルの声のフォルダ(限定キャラは別の声、それ以外は友人)
export const voiceOf = unit => CHARACTERS[unit?.charId]?.voice ?? unit?.friend;

// ── 強敵(イベントの強敵戦だけに出る。hidden: ガチャ・編成・CPU戦・オンラインに出ない) ──
// ステータスは Lv1 の値。Lv ごとの伸びはイベントの表(data/events.js)で掛ける
CHARACTERS['boss-w1'] = {
  id: 'boss-w1', friend: 'boss-w1', name: 'ゴーレムキーパー', rank: 'SSR', hidden: true, boss: true, variant: '鉄壁の守護神',
  base: { hp: 4500, mp: 30, atk: 150, def: 110, spd: 60, foc: 40 }, gaugeMax: 200,
  trait: 'counterChance', trait2: null, role: 'defense',
  skills: [
    atk('パンチング', 100),
    buff('スーパーセーブ', 'self', 'def', 1.3, 15),
    atk('ゴールキック', 70, 'enemyAll', 15),
    atk('鉄壁のゴールライン', 130, 'enemyAll', 0, [dot('ゴールポスト直撃', 'bruise', 'enemyAll', 0.5)]),
  ],
};

// レイドボス dog1(2026-12-25)。ボスは Lv で HP だけ伸びる(data/events.js の raid.grow)。子分は挑戦ごとに2匹
const dogChar = (id, name, base, trait, skills, more = {}) => ({ id, friend: id, name, rank: 'SR', hidden: true, enemy: true, base, gaugeMax: 150, trait, trait2: null, role: 'attack', skills, ...more });
CHARACTERS['boss-dog1'] = {
  ...dogChar('boss-dog1', 'ドン・バーナード', { hp: 16000, mp: 40, atk: 400, def: 100, spd: 50, foc: 40 }, 'tough', [
    atk('のしかかり', 110),
    atk('ぶちかまし', 150, 'enemy', 15),
    atk('ごろごろ転がり', 90, 'enemyAll', 15),
    atk('大地をゆるがす咆哮', 130, 'enemyAll', 0, [debuff('すくみ', 'enemyAll', 'spd', 0.8, 0.7)]),
  ], { rank: 'SSR', boss: true, variant: '巨大わんこ', role: 'defense', gaugeMax: 200 }),
};
CHARACTERS['dog-chihuahua'] = dogChar('dog-chihuahua', 'チワワ', { hp: 900, mp: 30, atk: 130, def: 50, spd: 140, foc: 60 }, 'counterChance', [
  atk('キャンキャン', 90), debuff('ふるえる目', 'enemy', 'atk', 0.8, 0.7, 10), atk('すばやいかみつき', 70, 'enemyAll', 15), atk('猛ダッシュ', 180),
]);
CHARACTERS['dog-shiba'] = dogChar('dog-shiba', '柴犬', { hp: 1200, mp: 30, atk: 140, def: 90, spd: 90, foc: 40 }, 'tough', [
  atk('ガブッ', 100), buff('がんこ', 'self', 'def', 1.3, 10), atk('しっぽアタック', 70, 'enemyAll', 15), atk('柴ドリル', 200),
]);
CHARACTERS['dog-dachs'] = dogChar('dog-dachs', 'ダックスフンド', { hp: 1100, mp: 30, atk: 110, def: 80, spd: 80, foc: 40 }, 'tough', [
  atk('ころがる', 90), { ...guard('胴長ガード'), wide: true }, buff('ほえる', 'allyAll', 'atk', 1.2, 15), atk('ロングタックル', 180),
]);
CHARACTERS['dog-pome'] = dogChar('dog-pome', 'ポメラニアン', { hp: 1000, mp: 40, atk: 100, def: 70, spd: 100, foc: 50 }, 'regen', [
  atk('もふパンチ', 80), buff('応援わんわん', 'allyAll', 'atk', 1.2, 15), buff('ふわふわ', 'allyAll', 'def', 1.2, 15), atk('ポメ旋風', 160, 'enemyAll'),
]);

// 遊べるキャラ(仮キャラを除く)。ガチャ・練習の相手はここから
export const playableIds = () => Object.values(CHARACTERS).filter(c => !c.hidden).map(c => c.id);
// 表示名: 限定キャラは二つ名つき(例: すがい〈冬の選手権〉)
export const displayName = c => (c?.variant ? `${c.name}〈${c.variant}〉` : c?.name ?? '');
// 恒常の(限定でない)遊べるキャラ。ガチャの恒常・CPU のランダムな相手はここから。rank を渡すとそのレアリティだけ
export const regularIds = rank => Object.values(CHARACTERS).filter(c => !c.hidden && !c.limited && (!rank || c.rank === rank)).map(c => c.id);
