// キャラ性能一覧(Markdown)を標準出力に書き出す: node scripts/char-sheet.mjs > 一覧.md
// 勝率の列は scripts/balance-sim.mjs の自動対戦で毎回計算する
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS, FRIENDSHIPS } = await import(R + 'data/characters.js');
const { BALANCE } = await import(R + 'data/balance.js');
const { GROWTH, capOf, STAT_KEYS, expToMax } = await import(R + 'game/growth.js');
const { describeSkill, traitInfo } = await import(R + 'ui/describe.js');
const { runSim } = await import(new URL('./balance-sim.mjs', import.meta.url).href);
const GAMES = 4000;
const { avgTurns, win: WIN } = runSim(GAMES);
const LBL = { hp: 'HP', mp: 'MP', atk: '攻撃', def: '防御', spd: '速さ', foc: '集中' };
const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);
const name = f => CHARACTERS[ids.find(i => CHARACTERS[i].friend === f)].name;
const pts = (GROWTH.maxLevel - 1) * GROWTH.pointsPerLevel;
const L = [];
L.push('# Command-Battle キャラ性能一覧', '');
L.push('> ゲームの数値をコードから自動で書き出したもの(scripts/char-sheet.mjs)。修正したい所はこのノートに直接書き込んでよい(コードには自動では戻らない。Claude に「この一覧の修正を反映して」と伝える)。', '');
L.push('## 共通のルール', '');
L.push(`- **Lv50(最大)でもらえるポイント**: ${pts}(1レベル ${GROWTH.pointsPerLevel})。1ポイントで HP +${GROWTH.perPoint.hp}、それ以外 +2`);
L.push(`- **ステータスの上限**: 基本値 × ${GROWTH.capRate.SR}(SR)/ × ${GROWTH.capRate.SSR}(SSR)。ポイントを振っても上限より上がらない`);
L.push(`- **覚醒**: 1回ごとに全ステータス +${GROWTH.awakenBonus * 100}%(最大5回で +20%)`);
L.push(`- **レベル上げ**: 飴1個で経験値 +${GROWTH.expPerCandy}。Lv50 までに飴 ${Math.ceil(expToMax(0) / GROWTH.expPerCandy)} 個`);
L.push('- **いちばん強い状態**: 上限まで振り、覚醒5回で **上限 × 1.2**');
L.push(`- **ダメージ**: 威力/100 × 攻撃 × 100/(100+防御) × ${BALANCE.damageScale} × 乱数 ${BALANCE.varianceMin}〜1.0`);
L.push(`- **会心**: 確率 = 集中 ÷ ${1 / BALANCE.critPerFocus}(最大 ${BALANCE.critMax * 100}%)、ダメージ ×${BALANCE.critMultiplier}`);
L.push(`- **状態異常・弱体の成功率**: 技の確率 + 集中 ÷ ${1 / BALANCE.statusChanceFocus}(${BALANCE.statusChanceMin * 100}〜${BALANCE.statusChanceMax * 100}%)`);
L.push(`- **必殺ゲージ**: 技を使う(攻撃・支援・弱体など)1回 +${BALANCE.gauge.action}、被弾1回 +${BALANCE.gauge.hit}、敵を倒すと +${BALANCE.gauge.kill}。満タンは SR 80、SSR は必殺技の強さで 100〜130`);
L.push(`- **連携**: 同じターン・同じ側で2人が必殺技を撃つと全員 ×${BALANCE.combo[1]}、3人なら全員 ×${BALANCE.combo[2]}`);
L.push(`- **MP**: ターンの終わりに +${BALANCE.mpRegen}(特性 MP回復+ は +${BALANCE.mpRegenTrait})`);
L.push(`- **継続ダメージ**: ターン終わりに「かけた人の攻撃 × 倍率」(防御無視・重ねがけ可)。${Object.values(BALANCE.dots).map(d => `${d.name} ×${d.ratio}・${d.turns}ターン`).join(' / ')}。食撃は与えたぶんかけた人が回復`);
L.push(`- **回復**: 回復技の回復量は一律 ×${BALANCE.healScale}(表の%は掛けたあとの値)。回復無効化の間は HP が回復しない`);
L.push(`- **勝ち負け**: 勝つと石(生き残り3人 100・2人 65・1人 30)、負けると出たキャラ全員 Lv −5`);
L.push(`- **反撃の威力** ${BALANCE.counterPower}。長期戦: ${BALANCE.lateStart + 1}ターン目からダメージ ×1.1、×1.2…`);
L.push('- **行動順**: 速さの高い順(必殺技も同じ)。アンカーで「最後に動く」を選んだキャラは最後', '');
L.push('## 特性', '');
L.push('| 特性 | 効果 | 持っているキャラ |', '|---|---|---|');
const traits = {};
for (const id of ids) for (const t of [CHARACTERS[id].trait, CHARACTERS[id].trait2].filter(Boolean)) (traits[t] ||= []).push(`${CHARACTERS[id].name} ${CHARACTERS[id].rank}`);
for (const [t, cs] of Object.entries(traits)) { const i = traitInfo(t); L.push(`| ${i.name} | ${i.text} | ${cs.join('、')}(${cs.length}体) |`); }
L.push('');
L.push('## ステータス一覧', '');
L.push('「基本」は Lv1・覚醒なしの値。「上限」は Lv50 でその項目に振り切ったときの値(全部を上限にはできない。必要ポイント合計を参照)。', '');
L.push('| キャラ | 特性 | HP | MP | 攻撃 | 防御 | 速さ | 集中 | 全部上限に必要なポイント | 必殺ゲージ | 自動対戦の勝率 |', '|---|---|---|---|---|---|---|---|---|---|---|');
for (const id of ids) {
  const c = CHARACTERS[id];
  const need = STAT_KEYS.reduce((a, k) => a + Math.ceil((capOf(id, k) - c.base[k]) / GROWTH.perPoint[k]), 0);
  const cells = STAT_KEYS.map(k => `${c.base[k]} → ${capOf(id, k)}`);
  L.push(`| ${c.name} ${c.rank} | ${[c.trait, c.trait2].filter(Boolean).map(t => traitInfo(t).name).join('・')} | ${cells.join(' | ')} | ${need}(持てるのは ${pts}) | ${c.gaugeMax} | ${WIN[id]}% |`);
}
L.push('', `自動対戦の勝率: ランダム編成で${GAMES}試合、「必殺技が撃てれば撃つ、それ以外は使える技からランダム」で戦わせたときの勝率(全員 Lv1)。人の戦い方とは違うので目安。平均 ${avgTurns} ターンで決着。`, '');
L.push('## キャラごとの技', '');
for (const id of ids) {
  const c = CHARACTERS[id];
  L.push(`### ${c.name} ${c.rank}(${[c.trait, c.trait2].filter(Boolean).map(t => traitInfo(t).name).join('・')})`, '');
  L.push('| | 技 | MP | 効果 |', '|---|---|---|---|');
  c.skills.forEach((s, i) => L.push(`| ${i === 3 ? '必殺' : '技' + (i + 1)} | ${s.name} | ${i === 3 ? 'ゲージ ' + c.gaugeMax : s.mp || '—'} | ${describeSkill(s).replace(/\|/g, '/')} |`));
  L.push('');
}
L.push('## 友情技(ペアの2人が同じターンに必殺技を撃つと、2発目がこれに変わる)', '');
L.push('| ペア | 友情技 | 効果 | 相乗効果 |', '|---|---|---|---|');
for (const f of FRIENDSHIPS.filter(f => !f.pair.includes('p1'))) L.push(`| ${name(f.pair[0])} + ${name(f.pair[1])} | ${f.skill.name} | ${describeSkill(f.skill).replace(/\|/g, '/')} | ${f.synergy?.text ?? '—'} |`);
L.push('');
L.push('## 修正したいこと(ここに書く)', '', '- ', '');
process.stdout.write(L.join('\n'));
