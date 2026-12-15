import { BALANCE } from '../data/balance.js';
import { GROWTH } from '../game/growth.js';
import { RATES, PICKUP_SHARE, PICKUP_DAYS } from '../game/gacha.js';
import { PULL_COST } from '../game/save.js';
import { MAX_AWAKEN, AWAKEN_COST, SHARD_PER_STONE, SHARD_PRICE } from '../game/awaken.js';
import { WIN_STONES } from '../game/outcome.js';
import { HARD_UNLOCK_LEVEL, HARD_STONE_MULT, HARD_RULES } from '../game/hard.js';
import { TURN_MS } from '../battle/session.js';
import { traitInfo } from './describe.js';

// ルールブック(2026-12-14 ユーザーの指示)。数値はゲームの設定値から作るので、調整してもずれない
const pct = x => `${Math.round(x * 1000) / 10}%`;
const TRAITS = ['reviveOnce', 'poisonImmune', 'counterChance', 'regen', 'tough', 'cleanse', 'anchor', 'holyLight', 'small', 'decoy', 'mpRegen'];

// [{ id, title, blocks: [{ h, p: [...] }] }]
export function rulebook() {
  const B = BALANCE, d = B.dots;
  const sud = n => B.suddenFirst + B.suddenStep * n;
  return [
    { id: 'flow', title: 'ゲームの流れ', blocks: [
      { h: '勝ち負け', p: ['3人対3人で戦い、相手の3人を全員倒したほうの勝ち。',
        `${B.lastTurn}ターン目の終わりまでに決着しなければ、倒した相手の人数が多いほうの勝ち。同じなら、残りの体力の合計が多いほうの勝ち。それも同じなら引き分け。`] },
      { h: 'ターンの進み方', p: ['毎ターン、3人それぞれの技(と対象)を選ぶ。両方が決めたら、全員の技が一度に進む。',
        `技を選ぶ時間は1ターン ${TURN_MS / 60000} 分(オンライン対戦)。時間切れのときは選びかけの技、選んでいないキャラは技1を使う。`,
        'ターンの終わりに、継続ダメージ・MP の回復・再生が起き、強化や弱体の残りターンが1減る。'] },
      { h: '動く順番', p: ['素早さが高いキャラから順に動く(強化・弱体も反映)。同じ素早さなら運で決まる。',
        '「誰よりも先に動く」技(SSR のかばうなど)は、素早さに関係なく最初に動く。特性「スモール」の2回目に選んだときも、その技だけ最初に動く(1回目は自分の番)。',
        '「最後に動く」(特性アンカー・反作用の技)は、全員のあとに動く。',
        '動く前に倒れたキャラの技は出ない。対象が先に倒れていたら、別の相手に向かう。'] },
      { h: 'サドンデス', p: [`${B.suddenStart}ターン目から、すべてのダメージが ${sud(0)} 倍になる。`,
        `そのあと ${B.suddenEvery} ターンごとに倍率が上がる(${B.suddenStart + B.suddenEvery}ターン目 ${sud(1)} 倍、${B.suddenStart + B.suddenEvery * 2}ターン目 ${sud(2)} 倍)。`,
        '継続ダメージと回復にはかからない。'] },
    ] },
    { id: 'stats', title: 'ステータス', blocks: [
      { h: '6つのステータス', p: ['HP: 体力。0 になると倒れる。',
        'MP: 技を使うのに必要。技ごとに使う量が決まっている(MP 0 の技はいつでも使える)。',
        '攻撃: 与えるダメージ・継続ダメージの強さ。',
        '防御: 受けるダメージを減らす。',
        '素早さ: 動く順番。高いほど先に動く。',
        `集中: 会心の出やすさと、状態変化の効きやすさ。`] },
      { h: 'MP', p: [`試合の始めは最大 MP の ${pct(B.mpStart)}。ターンの終わりに ${B.mpRegen} 回復する(特性「MP回復+」は ${B.mpRegenTrait})。最大 MP は超えない。`] },
      { h: '必殺ゲージ', p: [`技を使うと +${B.gauge.action}、攻撃を受けると +${B.gauge.hit}、相手を倒すと +${B.gauge.kill}。`,
        `キャラごとの最大値までたまると、4つ目の技「必殺技」が使える。使うと 0 に戻り、ほかの技と同じく使ったぶんの +${B.gauge.action} がたまる。`,
        '連携: 同じターンに同じチームの2人以上が必殺技を選ぶと、その必殺技は一番早いキャラの番にまとめて続けて撃つ(アンカーで「最後に動く」を選んだキャラは最後のまま)。',
        '連携で撃った必殺技には、キャラごとの「連携ボーナス」の効果が付く(キャラの詳細で見られる)。ダメージの倍率は変わらない。撃つ前に倒れた仲間は数えない。'] },
    ] },
    { id: 'damage', title: 'ダメージと回復', blocks: [
      { h: 'ダメージ', p: ['ダメージ = 技の威力 ÷ 100 × 攻撃 × 100 ÷ (100 + 防御) × ' + B.damageScale,
        `ここに 乱数(${B.varianceMin}〜1.0倍)・会心・サドンデスなどの倍率がかかる。最低でも 1。`,
        '例: 威力 100・攻撃 100 で、防御 100 の相手には 約 25、防御 0 の相手には 約 50。',
        '防御は、上がるほど効き目がゆるやかになる(防御 100 で半分、200 で 1/3)。'] },
      { h: '会心', p: [`会心の確率 = 集中 ÷ ${1 / B.critPerFocus}(最大 ${pct(B.critMax)})。会心のダメージは ${B.critMultiplier} 倍。`] },
      { h: '回復', p: ['回復の量は、回復する相手の最大 HP の割合で決まる(回復する人の攻撃などは関係ない)。最大 HP は超えない。',
        '「回復無効化」がかかっていると、HP が回復しない。'] },
      { h: '反撃・かばう', p: [`反撃: 単体攻撃を受けたとき、威力 ${B.counterPower} で殴り返す。`,
        'かばう: そのターン、味方への単体攻撃(毒などの技も)を代わりに受ける。全体攻撃はかばえない。'] },
    ] },
    { id: 'status', title: '状態変化', blocks: [
      { h: '強化・弱体', p: ['ステータスを決まったターンの間、何倍かにする。札の上の丸いマークに出る(赤は良い変化、青は悪い変化)。',
        '同じ種類を重ねると、倍率が掛け算で重なる(重ねがけの上限なし)。それぞれ自分の残りターンで切れる。'] },
      { h: '効きやすさ', p: [`弱体や継続ダメージの技には「効く確率」がある。実際の確率 = 技の確率 + (自分の集中 − 相手の集中) ÷ ${1 / B.statusChanceFocus}。`,
        `ただし最低 ${pct(B.statusChanceMin)}、最高 ${pct(B.statusChanceMax)}。「必ず効く」と書かれた技は確率なしで効く。`] },
      { h: '継続ダメージ', p: ['ターンの終わりに、かけた人の(かけた時点の)攻撃 × 倍率 のダメージを受ける。防御は関係ない。',
        ...Object.values(d).map(x => `${x.name}: 攻撃 × ${x.ratio}、${x.turns}ターン${x === d.devour ? '(与えたぶん、かけた人が回復する)' : ''}`),
        '同じ種類でも、重ねてかけるとそれぞれ別に数える(ダメージが足される)。',
        '治療の技で全部消せる。特性「タフネス」は半分、「毒無効」は毒にならない、「浄化」のキャラがいると味方の継続ダメージが1ターン早く切れる。'] },
    ] },
    { id: 'traits', title: '特性', blocks: [
      { h: '特性の一覧', p: TRAITS.map(traitInfo).filter(Boolean).map(t => `${t.name}: ${t.text}`) },
    ] },
    { id: 'grow', title: '育成', blocks: [
      { h: 'レベル', p: [`飴1個で経験値 +${GROWTH.expPerCandy}。バトルでも経験値が入る。最大 Lv${GROWTH.maxLevel}。`,
        `Lv が1上がるごとにポイント ${GROWTH.pointsPerLevel}。好きなステータスに振れる(1ポイントで HP +${GROWTH.perPoint.hp}、ほかは +${GROWTH.perPoint.atk})。`,
        `ステータスごとに上限があり、Lv1 の値の約 ${GROWTH.capRate.SR} 倍(SR)・${GROWTH.capRate.SSR} 倍(SSR)まで。`] },
      { h: '覚醒', p: [`同じキャラがガチャで出ると、そのキャラの「覚醒石」+1。覚醒石を使って覚醒する(最大 ${MAX_AWAKEN})。`,
        `必要な石は 1段階目から ${AWAKEN_COST.join('・')} 個。覚醒1段階ごとに全ステータス +${pct(GROWTH.awakenBonus)}。`,
        `覚醒石は砕いて「聖晶」にできる(SR ${SHARD_PER_STONE.SR}・SSR ${SHARD_PER_STONE.SSR})。聖晶 ${SHARD_PRICE.SR} で SR、${SHARD_PRICE.SSR} で SSR の、持っているキャラの覚醒石と交換できる。`] },
      { h: '戦闘力', p: ['キャラの強さの目安。ステータス・特性・技から計算した数字で、勝ち負けを決めるものではない。'] },
    ] },
    { id: 'modes', title: 'ガチャ・対戦', blocks: [
      { h: 'ガチャ', p: [`1回 石 ${PULL_COST}、10回 石 ${PULL_COST * 10}。SSR ${pct(RATES.SSR)}・SR ${pct(RATES.SR)}・飴 ${pct(1 - RATES.SSR - RATES.SR)}。`,
        '「10回引く」の10回目は SR 以上確定。',
        `ピックアップガチャ: SSR が出たら ${pct(PICKUP_SHARE)} でピックアップの SSR。${PICKUP_DAYS}日ごとに入れ替わる。`] },
      { h: '石のもらい方', p: [`勝つと、生き残った人数で 3人 ${WIN_STONES[3]}・2人 ${WIN_STONES[2]}・1人 ${WIN_STONES[1]} 石。負けたら何もない(Lv も下がらない)。`,
        'CPU戦は CPU の Lv が高いほど石が多い。'] },
      { h: '裏モード', p: [`CPU Lv${HARD_UNLOCK_LEVEL} 以上に勝つと出てくる。編成に縛りを付けて戦い、勝てば石がさらに ×${HARD_STONE_MULT}。`,
        ...HARD_RULES.map(r => `${r.name}: ${r.text}`)] },
    ] },
  ];
}
