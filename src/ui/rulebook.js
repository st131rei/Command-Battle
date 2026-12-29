import { BALANCE } from '../data/balance.js';
import { GROWTH } from '../game/growth.js';
import { RATES, PICKUP_SHARE, PICKUP_DAYS } from '../game/gacha.js';
import { PULL_COST } from '../game/save.js';
import { MAX_AWAKEN, AWAKEN_COST, SHARD_PER_STONE, SHARD_PRICE } from '../game/awaken.js';
import { WIN_STONES } from '../game/outcome.js';
import { HARD_UNLOCK_LEVEL, HARD_STONE_MULT, HARD_RULES } from '../game/hard.js';
import { TURN_MS } from '../battle/session.js';
import { CPU_LEVELS, CPU_MAX, cpuStoneMult, UNDER_FULL, UNDER_FLOOR, UNDER_MIN } from '../game/cpu.js';
import { RANK } from '../game/profile.js';
import { START_STONES } from '../game/save.js';
import { ONLINE_MS, INVITE_MS } from '../game/friends.js';
import { traitInfo } from './describe.js';
import { COSMETICS, COSMETIC_KIND_NAMES } from '../data/cosmetics.js';
import { EVENTS } from '../data/events.js';
import { CHARACTERS, displayName } from '../data/characters.js';
import { eventState } from '../game/event.js';
import { EQUIP_KINDS, shopItems } from '../game/shop.js';

const priceRange = kind => { const p = shopItems(kind).map(id => COSMETICS[id].price); const lo = Math.min(...p), hi = Math.max(...p); return lo === hi ? `${lo}` : `${lo}〜${hi}`; };

// ルールブック(2026-12-14 ユーザーの指示)。数値はゲームの設定値から作るので、調整してもずれない
const pct = x => `${Math.round(x * 1000) / 10}%`;
const TRAITS = ['redeliver', 'reviveOnce', 'poisonImmune', 'counterChance', 'regen', 'tough', 'blessing', 'prepared', 'transfer', 'anchor', 'holyLight', 'small', 'mpRegen'];

// イベントの章で説明するイベント: 開催中・交換所のもの → 次に開くもの → 最後に開いたもの
export function rulebookEvent(now = Date.now(), list = EVENTS) {
  const cur = eventState(now, list)?.ev;
  if (cur) return cur;
  const dated = list.filter(ev => Number.isFinite(ev.start)).sort((a, b) => a.start - b.start);
  return dated.find(ev => ev.start > now) ?? dated.at(-1) ?? list[0];
}

const boostText = EV => `${Object.entries(EV.boost).map(([id, b]) => `${displayName(CHARACTERS[id])} +${Math.round(b * 100)}%`).join('・')}。覚醒1段階ごとに +${Math.round(EV.boostPerAwaken * 100)}%`;
const QUIT = '挑戦の途中でアプリを閉じると、その挑戦は無かったことになる(ダメージもメダルも入らない)。降参すると、それまでのダメージは残る。';

export function eventBlocks(EV) {
  const r = BALANCE.raid;
  const shop = { h: '交換所', p: [`イベントは ${EV.days} 日間。交換所は終わってから ${EV.shopDays} 日間だけ開いている。メダルで限定キャラ・覚醒石${EV.exchange.some(x => x.kind === 'cosmetic') ? '・限定の見た目' : ''}などと交換できる。`,
    '交換で手に入れた限定キャラを、もう持っていたら覚醒石になる。余ったメダルは消えずに残る。',
    ...(EV.gacha ? [`イベント中はガチャに「限定ガチャ」が出る。SSR が出たら ${PICKUP_SHARE * 100}% で限定 SSR、SR が出たら ${Math.round(EV.gacha.srShare * 100)}% で限定 SR。`] : [])] };
  if (EV.kind === 'raid') return [
    { h: 'みんなで倒すボス', p: [
      `みんなで1体のボスのHPを削る。何回でも挑めて、1回の挑戦は最大${EV.maxTurns}ターン。`,
      `ボスへの累計ダメージと1回の最高ダメージで順位を競おう。とどめを狙うなら残りHPに注目！`,
      `日本時間の毎日0時に弱点が替わる。挑戦時の弱点に合わせて編成するとダメージ×${r.weakness}。`,
      `メダル特効の仲間を編成しよう。${boostText(EV)}。`] },
    { h: 'ボスの攻め方と隙', p: [
      `${r.chargeEvery}ターンごとにため、次のターンに全体攻撃「${CHARACTERS[EV.boss].raidStrike.name}」。その後は息切れで${r.defTurns}ターン防御×${r.def}。`,
      `子分${r.minions}匹を倒すとボスは無防備。戦闘終了まで受けるダメージ×${EV.raid.exposedTake}。`,
      `倒すとLvが上がり、HP×${EV.raid.grow}で復活。Lvごとに攻撃・防御・素早さ・集中が上がり、受けるダメージと反応に必要なダメージもLv1の${Math.round(EV.raid.takeStep * 100)}%ずつ増える。`] },
    { h: '1回の挑戦で与えたダメージと反応 Lv1', p: [
      `${r.flinch}でひるむ。${r.defTurns}ターン防御×${r.def}。`,
      `${r.stun}で気絶。ためが消え、次の行動を休む。`,
      `${2 * r.repeat}でキレて攻撃×${r.anger}。以降${r.repeat}ごとに気絶とキレをくり返し、攻撃は最大×${Number((r.anger ** r.angerMax).toFixed(2))}。`] },
    { h: '挑戦の終了', p: [
      'ボスを倒すと、その挑戦は勝ちで終わる。',
      '途中でアプリを閉じるとダメージもメダルも入らない。降参すると、それまでのダメージは残る。'] },
    { h: 'メダル', p: [`ボスに与えたダメージ ${EV.medal.per} ごとにメダル 1。とどめでメダル +${EV.medal.killBonus}・星片 +${EV.medal.killStones}。`,
      '挑戦回数や累計ダメージのミッションを達成すると、メダルや星片がもらえる。'] },
    { h: 'みんなの報酬・ランキング', p: ['みんなでボスを倒して Lv が上がるたびに、ボスに1以上ダメージを与えた人は「みんなの報酬」を受け取れる。',
      'ランキングはボスへの「累計」と「1回の最高」の2種類。同じダメージなら同順位。開催終了の翌日0時に順位が決まり、それぞれの報酬がプレゼントBOXに届く。'] },
    shop,
  ];
  return [
    { h: '強敵戦', p: [`イベント中は「イベント」タブで強敵に挑める。自分の使う編成で、1回の挑戦は最大 ${EV.maxTurns} ターン。`,
      '倒しきれなくても、与えたダメージは強敵に残る。次の挑戦は続きの HP から始まる(何回でも挑める)。',
      `倒すと強敵の Lv が1上がり、HP 満タンで出直す(Lv が1上がるごとに HP ×${EV.grow.hp}、攻撃・防御 ×${EV.grow.atk})。`,
      QUIT] },
    { h: 'メダル', p: [`与えたダメージ ${EV.medal.per} ごとにメダル 1、倒すと +${EV.medal.killBonus}。`,
      `特効: イベントの限定キャラを編成に入れて挑むとメダルが増える(${boostText(EV)})。`,
      ...(EV.firstKill ? [`強敵を初めて倒した Lv ごとに、メダル Lv×${EV.firstKill.perLv}。Lv${EV.firstKill.every} ごと(Lv${EV.firstKill.until} まで)に星片 ${EV.firstKill.stones}。`] : []),
      'ミッション(挑む回数・倒した Lv・累計ダメージなど)を達成すると、メダルや星片がもらえる。'] },
    { ...shop, h: EV.gacha ? '交換所・限定ガチャ' : '交換所' },
  ];
}

// [{ id, title, blocks: [{ h, p: [...] }] }]。now: イベントの章で、どのイベントを説明するか
export function rulebook(now = Date.now()) {
  const trainer = CHARACTERS['matsumura-ssr-dog'];
  const B = BALANCE, d = B.dots;
  const sud = n => B.suddenFirst + B.suddenStep * n;
  return [
    { id: 'flow', title: 'ゲームの流れ', blocks: [
      { h: '勝ち負け', p: ['3人対3人で戦い、相手の3人を全員倒したほうの勝ち。',
        `${B.lastTurn}ターン目の終わりまでに決着しなければ、倒した相手の人数が多いほうの勝ち。同じなら、残りの体力の合計が多いほうの勝ち。それも同じなら引き分け。`] },
      { h: 'ターンの進み方', p: ['毎ターン、3人それぞれの技(と対象)を選ぶ。両方が決めたら、全員の技が一度に進む。',
        `技を選ぶ時間は1ターン${TURN_MS / 60000}分。時間切れのときは選びかけの技、選んでいないキャラは技1を使う。`,
        '前のターンに選んだ技と対象は、次のターンにそのまま残る(使えなくなった技・倒れた対象は選び直し)。',
        'ターンの終わりに、継続ダメージ・MP の回復・再生が起き、強化や弱体の残りターンが1減る。'] },
      { h: '動く順番', p: ['素早さが高いキャラから順に動く(強化・弱体も反映)。同じ素早さなら運で決まる。',
        '「誰よりも先に動く」技(SSR のかばうなど)は、素早さに関係なく最初に動く。特性「スモール」の2回目に選んだときも、その技だけ最初に動く(1回目は自分の番)。',
        '「最後に動く」(特性アンカー)は、全員のあとに動く。アンカーで「最後に動く」にしても、「誰よりも先に動く」技を選んだときは最初に動く(アンカーの倍率もかからない)。',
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
      { h: 'MP', p: [`試合の始めは最大 MP の ${pct(B.mpStart)}。ターンの終わりに ${B.mpRegen} 回復する(特性「MP回復+」は ${B.mpRegenTrait})。最大 MP は超えない。`,
        'MP が足りない技は選べない。MP を回復する技もある。'] },
      { h: '必殺ゲージ', p: [`技を使うと +${B.gauge.action}、攻撃を受けると +${B.gauge.hit}、相手を倒すと +${B.gauge.kill}。`,
        `キャラごとの最大値までたまると、4つ目の技「必殺技」が使える。使うと 0 に戻り、ほかの技と同じく使ったぶんの +${B.gauge.action} がたまる。`,
        '「必殺ゲージの上昇量」を上げる強化(速読など)がかかっている間は、たまる量がその倍率になる。ゲージを直接ふやす技もある。',
        '連携: 同じターンに同じチームの2人以上が必殺技を選ぶと連携になる。必殺技は、生きている中で一番早いキャラの番にまとめて続けて撃つ。スモールの2回目の必殺技も一緒に撃つ。アンカーで「最後に動く」を選んだキャラの必殺技だけは、最後に撃つ。前のターンから引き継いだ「最後に動く」は、必殺技を選ぶと外れる。',
        '連携で撃った必殺技には、キャラごとの「連携ボーナス」の効果が付く(キャラの詳細で見られる)。ダメージの倍率は変わらない。',
        '撃つときに、必殺技を選んだ仲間がもう倒れていれば、その仲間は数えない。先に撃ったあとで仲間が倒れても、付いたボーナスはそのまま。'] },
    ] },
    { id: 'damage', title: 'ダメージと回復', blocks: [
      { h: 'ダメージ', p: ['ダメージ = 技の威力 ÷ 100 × 攻撃 × 100 ÷ (100 + 防御) × ' + B.damageScale,
        `ここに 乱数(${B.varianceMin}〜1.0倍)・会心・サドンデスなどの倍率がかかる。最低でも 1。`,
        '例: 威力 100・攻撃 100 で、防御 100 の相手には 約 25、防御 0 の相手には 約 50。',
        '防御は、上がるほど効き目がゆるやかになる(防御 100 で半分、200 で 1/3)。'] },
      { h: '会心', p: [`会心の確率 = 集中 ÷ ${1 / B.critPerFocus}(最大 ${pct(B.critMax)})。会心のダメージは ${B.critMultiplier} 倍。`,
        '継続ダメージは会心にならない。防御を無視する技(発勁など)は、相手の防御を 0 として計算する。'] },
      { h: '回復', p: ['回復の量は、回復する相手の最大 HP の割合で決まる(回復する人の攻撃などは関係ない)。最大 HP は超えない。',
        '「治療」と書かれた回復技は、継続ダメージもすべて消す。',
        '「回復無効化」がかかっていると、HP が回復しない(回復技・再生・食撃の回復も)。'] },
      { h: '反撃', p: [`反撃: 単体攻撃(威力のある技)を受けて生きていたら、威力 ${B.counterPower} で殴り返す。反撃は反撃されない。`,
        `「構え」などの反撃の技を使ったターンは毎回、特性「反撃」は ${pct(B.counterTraitChance)} の確率で反撃する。全体攻撃には反撃しない。`] },
      { h: 'かばう', p: ['かばう: そのターン、ほかの味方への単体攻撃(毒などの技も)を代わりに受ける。全体攻撃はかばえない。アレンの追撃も単体攻撃なのでかばえる。なかた SSR のかばうは受けるダメージが 1.3 倍。',
        '死ぬ気でかばう(おがた SSR): 単体攻撃に加えて全体攻撃も、ほかの味方の分をすべて代わりに受ける。代わりに受けた分のダメージは 1.2 倍(自分の分はそのまま)。',
        '技の追加効果は、かばって受けた相手にかかる。死ぬ気でかばうで受けた全体攻撃の、敵全体への追加効果(弱体・回復無効なども)も、代わりに受けたキャラにかかる。'] },
    ] },
    { id: 'status', title: '状態変化', blocks: [
      ...CHARACTERS['kinpara-ssr-bd'].spec.map(({ h, p }) => ({ h, p })),
      ...(trainer.unreleased ? [] : trainer.spec),
      { h: '強化・弱体', p: ['ステータスを決まったターンの間、何倍かにする。札の上の丸いマークに出る(赤は良い変化、青は悪い変化)。キャラを長押しすると、残りターンなどの詳しい状況が見られる。',
        '同じ種類を重ねると、倍率が掛け算で重なる(重ねがけの上限なし)。それぞれ自分の残りターンで切れる。'] },
      { h: '効きやすさ', p: [`弱体や継続ダメージの技には「効く確率」がある。実際の確率 = 技の確率 + (自分の集中 − 相手の集中) ÷ ${1 / B.statusChanceFocus}。`,
        `ただし最低 ${pct(B.statusChanceMin)}、最高 ${pct(B.statusChanceMax)}。「必ず効く」と書かれた技は確率なしで効く。`] },
      { h: '継続ダメージ', p: ['ターンの終わりに、かけた人の(かけた時点の)攻撃 × 倍率 のダメージを受ける。防御は関係ない。',
        ...Object.values(d).map(x => `${x.name}: 攻撃 × ${x.ratio}、${x.turns}ターン${x === d.devour ? '(与えたぶん、かけた人が回復する)' : ''}`),
        '同じ種類でも、重ねてかけるとそれぞれ別に数える(ダメージが足される)。',
        '治療の技で全部消せる。特性「タフネス」は半分、「毒無効」は毒にならない。',
        '半減(まつむら SSR のグレープ乾杯): かかっている毒・やけどの効果量を半分にする。一度半分にしたものは、もう一度かけても半分のまま。あとからかかった毒・やけどは元の強さ。',
        '時間指定便は1〜3ターン後の終わりに届く。宛先の📦は届くまでのターン数。かばうと反撃はできない。',
        '受取拒否はそのターンに受けた攻撃ダメージの50%を返し、弱体・回復無効・継続ダメージも移す。',
        '年賀くじは味方ごとに必殺ゲージ満タン・攻撃強化・HP回復のどれかが当たる。連携すると全員2等以上。',
        '触媒(うすくら SSR): 敵1体の継続ダメージを、その場でもう1回受けさせる。残りターンは減らない。',
        '劇薬(うすくらの連携ボーナス): 敵の継続ダメージが、それぞれ1ターン長く続く。'] },
      { h: '回復無効化', p: ['かかっている間、HP が回復しない。ターンの終わりに残りが1減る。もう一度かけられたら、長いほうが残る。必ず効く。'] },
      { h: 'カフェイン中毒', p: [`なかた SSR のカフェインチャージを使うたびにカフェインが1つたまる。${B.caffeineLimit}回目を使うと、効果のあとにカフェイン中毒になり、自分が ${B.caffeineBlockTurns} ターン回復無効化になる(たまった数は 0 に戻る)。中毒のあいだにカフェインチャージを使うと、たまらずに中毒が ${B.caffeineExtend} ターン延びる。回復無効が切れると中毒も終わる。`] },
    ] },
    { id: 'traits', title: '特性', blocks: [
      { h: '特性の一覧', p: TRAITS.map(traitInfo).filter(Boolean).map(t => `${t.name}: ${t.text}`) },
    ] },
    { id: 'grow', title: '育成', blocks: [
      { h: 'レベル', p: [`キャラの経験値は飴で上がる(1個で +${GROWTH.expPerCandy})。バトルではキャラの経験値は入らない。最大 Lv${GROWTH.maxLevel}。飴はガチャで出る(1回 1〜10個)。`,
        `Lv が1上がるごとにポイント ${GROWTH.pointsPerLevel}。好きなステータスに振れる(1ポイントで HP +${GROWTH.perPoint.hp}、ほかは +${GROWTH.perPoint.atk})。振ったポイントはいつでも戻して振り直せる。`,
        `ステータスごとに上限があり、Lv1 の値の約 ${GROWTH.capRate.SR} 倍(SR)・${GROWTH.capRate.SSR} 倍(SSR)まで。`] },
      { h: '覚醒', p: [`同じキャラがガチャで出ると、そのキャラの「覚醒石」+1。覚醒石を使って覚醒する(最大 ${MAX_AWAKEN})。`,
        `必要な覚醒石は 1段階目から ${AWAKEN_COST.join('・')} 個。覚醒1段階ごとに全ステータス +${pct(GROWTH.awakenBonus)}。`,
        `覚醒石は砕いて「聖晶」にできる(SR ${SHARD_PER_STONE.SR}・SSR ${SHARD_PER_STONE.SSR})。聖晶 ${SHARD_PRICE.SR} で SR、${SHARD_PRICE.SSR} で SSR の、持っているキャラの覚醒石と交換できる。`] },
      { h: '戦闘力', p: ['キャラの強さの目安。ステータス・特性・技から計算した数字で、勝ち負けを決めるものではない。'] },
      { h: '編成', p: ['3人で1チーム。編成は3つまで作れて、「使う編成」で戦う。',
        '同じキャラは入れられない。同じ友人の SR と SSR も一緒には入れられない。'] },
      { h: 'プレイヤーランク', p: [`バトルの勝ちで ${RANK.exp.win}・負けで ${RANK.exp.lose}・引き分けで ${RANK.exp.draw} のランク経験値(降参の負けは 0)。`,
        `ランクが上がるたびに星片 ${RANK.stones}。最大ランク ${RANK.max}。上がるほど次のランクまでに多く要る(1→2 が ${RANK.need(1)}、${RANK.max - 1}→${RANK.max} が ${RANK.need(RANK.max - 1)})。`] },
    ] },
    { id: 'modes', title: 'ガチャ・対戦', blocks: [
      { h: 'ガチャ', p: [`1回 星片 ${PULL_COST}、10回 星片 ${PULL_COST * 10}。SSR ${pct(RATES.SSR)}・SR ${pct(RATES.SR)}・飴 ${pct(1 - RATES.SSR - RATES.SR)}。`,
        '「10回引く」の10回目は SR 以上確定。',
        `はじめは星片 ${START_STONES}。`,
        `ピックアップガチャ: SSR が出たら ${pct(PICKUP_SHARE)} でピックアップの SSR。${PICKUP_DAYS}日ごとに入れ替わる。`] },
      { h: '星片のもらい方', p: [`勝つと、生き残った人数で 3人 ${WIN_STONES[3]}・2人 ${WIN_STONES[2]}・1人 ${WIN_STONES[1]} 星片。負けたら何もない(Lv も下がらない)。`,
        `通常戦は CPU の Lv で星片が変わる(Lv1 ×${cpuStoneMult(1)}・Lv4 ×${cpuStoneMult(4)}・Lv${CPU_MAX} ×${cpuStoneMult(CPU_MAX)})。ただし相手の戦闘力が自分のチームの ${UNDER_FULL * 100}% より低いと星片が減り、${UNDER_FLOOR * 100}% 以下では ×${UNDER_MIN} 倍になる。フレンド戦では星片は増えない。`,
        'プレイヤーランクが上がったときにも星片がもらえる。'] },
      { h: '通常戦', p: [`CPU の強さは Lv1〜${CPU_MAX}。Lv が上がるほど、相手チームの戦闘力が高く、強い組み合わせで、技の選び方も賢くなる。`,
        `相手チームの戦闘力は Lv ごとに決まっている(Lv1 約${CPU_LEVELS[0].power}〜Lv${CPU_MAX} 約${CPU_LEVELS[CPU_MAX - 1].power})。キャラを育てるほど、高い Lv に勝てるようになる。`,
        '編成を作っていないときは、ランダムな3人で練習できる(勝っても負けても何も変わらない)。'] },
      { h: '裏モード', p: [`CPU Lv${HARD_UNLOCK_LEVEL} 以上に勝つと出てくる。編成に縛りを付けて戦い、勝てば星片がさらに ×${HARD_STONE_MULT}。`,
        ...HARD_RULES.map(r => `${r.name}: ${r.text}`)] },
    ] },
    { id: 'online', title: 'フレンド戦', blocks: [
      { h: '途中で切れたとき', p: ['対戦中に自分の回線が切れた・画面を裏に回している間に切れた・アプリを閉じたら負け(閉じたときは次に開いたときに負けになる)。',
        '相手が閉じた・去ったときは勝ち。どちらのせいかわからない切れ方のときは、勝ち負けをつけない。'] },
      { h: '降参', p: ['バトル中の降参ボタンで負けにできる(確認あり)。降参の負けはランク経験値なし。'] },
      { h: 'フレンド', p: ['フレンドコードで申請し、相手が承認するとフレンドになる。',
        `最後にアプリを開いてから ${ONLINE_MS / 1000} 秒以内のフレンドは「オンライン」と出る(アプリを閉じると、すぐオフラインになる)。`,
        `リアルタイム対戦: フレンドに申し込み、相手が受けると2人で対戦する。申し込みは ${INVITE_MS / 1000} 秒で切れる。`,
        'フレンド戦は星片が増えない。増えるのはランク経験値だけ。'] },
    ] },
    { id: 'event', title: 'イベント', blocks: eventBlocks(rulebookEvent(now)) },
    { id: 'shop', title: 'ショップ', blocks: [
      { h: '飴で買える見た目', p: ['ホームの「ショップ」かメニューから開く。余った飴で、見た目だけのアイテムを買える(強さは変わらない)。',
        ...EQUIP_KINDS.filter(k => shopItems(k).length).map(k => `${COSMETIC_KIND_NAMES[k]}: ${shopItems(k).length}種類・飴 ${priceRange(k)}`),
        '称号はホームの札とプロフィールに、背景はホームに、プレイマットはバトル画面に出る。',
        '買ったものはショップでいつでも「使う」「外す」を切り替えられる。同じものは1回だけ買える。'] },
    ] },
    { id: 'controls', title: '操作', blocks: [
      { h: '技の選び方', p: ['技をタップしてから、光っている対象(相手か味方)をタップすると決まる。対象のない技は、同じ技をもう一度タップで決まる。',
        '味方の札をタップすると、技を選ぶキャラを切り替えられる(選んだ技も選び直せる)。全員決まったら「選択完了」。',
        '特性「スモール」: 1回目の技を決めると2回目を選ぶ。「1回目の技 ⇄」「2回目の技 ⇄」のボタンで行き来できる。',
        '特性「アンカー」: 「最後に動く: ON/OFF」のボタンで切り替える(次のターンにも残る)。'] },
      { h: 'バトル中', p: ['キャラを長押しすると、ステータス・強化と弱体・特性・技・状態が見られる。',
        'ログのボタンでこれまでの行動を見返せる。速さのボタンで再生を2倍速にできる。',
        '通常戦では、再生中にタップすると今のキャラの行動を飛ばせる(リアルタイム対戦では飛ばせない)。'] },
    ] },
  ];
}
