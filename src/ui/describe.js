import { BALANCE } from '../data/balance.js';
import { effectiveStat } from '../battle/damage.js';

// 技・特性・ステータスの説明文。データから作るので、数値を直しても説明はずれない
export const TARGET_LABEL = { enemy: '敵1体', enemyAll: '敵全体', allyDown: '戦闘不能の味方1体', ally: '味方1体', allyAll: '味方全体', self: '自分' };
const STAT_LABEL = { atk: '攻撃', def: '防御', spd: '速さ', foc: '集中' };
// 強化・弱体の項目名(必殺ゲージの上昇量を含む)
const MOD_LABEL = { ...STAT_LABEL, gauge: '必殺ゲージの上昇量', cut: '受けるダメージ' };
const ALSO_LABEL = { lottery: '年賀くじ', dispel: '強化解除', attack: '攻撃', heal: '回復', buff: '強化', debuff: '弱体', poison: '毒', gauge: 'ゲージ', guard: 'かばう', counter: '反撃', mp: 'MP', healBlock: '回復無効', mpDrain: 'MP減少', catalyst: '触媒', extendDots: '劇薬' };
// 継続ダメージの名前(毒・打撲・電気・食撃・やけど)
const dotName = kind => BALANCE.dots[kind || 'poison']?.name ?? '毒';
const alsoLabel = a => (a.kind === 'poison' ? dotName(a.dot) : ALSO_LABEL[a.kind]);
const pct = x => `${Math.round(x * 100)}%`;
// 実際の判定(statusChance)と同じ範囲に収める
const clampChance = c => Math.min(BALANCE.statusChanceMax, Math.max(BALANCE.statusChanceMin, c));
const chanceNote = c => `基本確率${pct(clampChance(c))}`;

// 技ボタンの1行
export function skillSummary(sk) {
  const t = TARGET_LABEL[sk.target] ?? '';
  let s;
  switch (sk.kind) {
    case 'ban': s = t + '・選んだ技を' + BALANCE.banTurns + 'ターン封じる'; break;
    case 'stay': s = 'アレンの攻撃×' + BALANCE.dog.stayMult + '・3回まで'; break;
    case 'mpDrain': s = t + '・MP−' + sk.amount; break;
    case 'parcel': s = t + '・1〜3ターン後に攻撃'; break;
    case 'refuse': s = t + '・被ダメージの' + pct(sk.ratio) + 'と弱体を返す'; break;
    case 'lottery': s = '味方全体・年賀くじ'; break;
    case 'attack': s = `${t}・威力${sk.power}${sk.pierce ? '・防御半分無視' : ''}`; break;
    case 'dispel': s = '強化をランダムに1つ解除'; break;
    case 'stealBuffs': s = t + '・強化をすべて奪う'; break;
    case 'revive': s = t + '・HP' + pct(sk.ratio) + 'で蘇生' + (sk.fallback ? '/いなければ味方全体・攻撃・防御・速さ・集中×' + sk.fallback.mult : ''); break;
    case 'heal': s = `${t}・HP${pct(sk.ratio)}回復${sk.cure ? '・治療' : ''}${sk.soften ? '・毒やけど半減' : ''}`; break;
    case 'buff': s = `${t}・${sk.stat === 'gauge' ? 'ゲージ上昇' : sk.stat === 'cut' ? '被ダメ' : STAT_LABEL[sk.stat]}×${sk.mult}`; break;
    case 'debuff': s = `${t}・${STAT_LABEL[sk.stat]}×${sk.mult}${sk.sure ? '' : `・${pct(clampChance(sk.chance))}`}`; break;
    case 'poison': s = `${t}・${sk.power ? `威力${sk.power}・` : ''}${dotName(sk.dot)}${sk.sure ? '' : pct(clampChance(sk.chance))}`; break;
    case 'guard': s = `${sk.first ? '最初に動いて' : ''}味方を${sk.wide ? '全体攻撃からも' : ''}かばう`; break;
    case 'counter': s = '反撃の構え'; break;
    case 'gauge': s = `${t}・ゲージ+${sk.amount}`; break;
    case 'mp': s = `${t}・MP+${sk.amount}`; break;
    case 'healBlock': s = `${t}・回復無効${sk.turns}T`; break;
    case 'catalyst': s = `${t}・継続ダメージをもう1回`; break;
    case 'extendDots': s = `${t}・継続ダメージ+${sk.amount}T`; break;
    default: s = t;
  }
  if (sk.perSpot) s = t + '・索敵+' + sk.spots + '後、威力' + sk.power + '×索敵数';
  else if (sk.spots && sk.kind === 'attack' && sk.target === 'enemyAll') s = t + '・索敵+' + sk.spots + '後、威力' + sk.power;
  else if (sk.spots) s += '・索敵+' + sk.spots;
  if (sk.spotBonus) s += '+索敵数×' + sk.spotBonus;
  if (sk.markFirst) s = 'マーキング・' + s;
  if (sk.mark) s += '・マーキング';
  if (sk.stealOne) s = `${t}・強化を1つ奪って味方に渡す／なければ威力${sk.power}・味方の攻撃×${BALANCE.advanceMult}`;
  if (sk.wall) s += `×1〜${BALANCE.wallMaxHits}回`;
  if (sk.homeRun) s += `・HP${pct(BALANCE.homeRunHp)}以下で${BALANCE.homeRunPower}`;
  if (sk.kind === 'finePlay') s = `先制・味方1体の被ダメージ×${BALANCE.finePlayTake}・${BALANCE.finePlayLimit}回まで`;
  if (sk.markOnCrit) s += '×' + sk.hits + '・会心でマーキング';
  if (sk.dogHit) s = 'アレン・' + s;
  if (sk.keepsake) s += '・残り香ごとに×1.2';
  if (sk.selfCost) s += '・最大HPの' + pct(sk.selfCost) + 'を失う';
  const extra = [...new Set((sk.also || []).map(alsoLabel).filter(Boolean))];
  return extra.length ? `${s} ${extra.map(x => '+' + x).join(' ')}` : s;
}

// 詳細画面の文。追加効果は「。」でつなぐ
export function describeSkill(sk) {
  const t = TARGET_LABEL[sk.target] ?? '';
  let s;
  switch (sk.kind) {
    case 'ban': s = t + 'の技から選んだ技を' + BALANCE.banTurns + 'ターン封じる'; break;
    case 'stay': s = 'アレンの攻撃を' + BALANCE.dog.stayMult + '倍にする。3回まで重ねがけ可能。この効果はアレンが戦闘不能になるまで永続する。使った次のターンは取ってこい!に変わり、3回重ねると取ってこい!だけになる'; break;
    case 'mpDrain': s = t + 'のMPを必ず' + sk.amount + '減らす'; break;
    case 'parcel': s = t + 'に荷物を送る。' + Object.entries(sk.powers).map(([n, power]) => `${n}ターン後は威力${power}`).join('、'); break;
    case 'refuse': s = `${t}にこのターンに受けた攻撃ダメージの${pct(sk.ratio)}を返し、弱体・回復無効・継続ダメージを移す`; break;
    case 'lottery': s = '味方全員が年賀くじを引く。1等は必殺ゲージ満タン、2等は2ターン攻撃1.3倍、3等は最大HPの15%回復'; break;
    case 'attack': s = `${t}に威力${sk.power}の攻撃${sk.pierce ? '。相手の防御の半分を無視する' : ''}`; break;
    case 'dispel': s = t + 'の強化をランダムに1つ解除する'; break;
    case 'stealBuffs': s = t + 'の強化をすべて、倍率と残りターンを保って自分に移す'; break;
    case 'revive': s = t + 'を最大HPの' + pct(sk.ratio) + 'で蘇生する'
      + (sk.fallback ? `。戦闘不能の味方がいなければ、味方全体の攻撃・防御・速さ・集中×${sk.fallback.mult}(${sk.fallback.turns}ターン)` : ''); break;
    case 'heal': s = `${t}のHPを最大の${pct(sk.ratio)}回復${sk.cure ? 'し、継続ダメージを治す' : ''}${sk.soften ? 'し、毒・やけどの効果量を半減する(重ねがけ不可)' : ''}`; break;
    case 'buff': s = sk.name === '郵便バイク' ? `${sk.turns}ターン、自分の攻撃を${sk.mult}倍にする` : `${t}の${MOD_LABEL[sk.stat]}を${sk.mult}倍にする(${sk.turns}ターン)`; break;
    case 'debuff':
      if (sk.name === '遠吠え' || sk.name === '咆哮') {
        s = `${chanceNote(sk.chance)}で${sk.turns}ターン、${t}の${MOD_LABEL[sk.stat]}を${sk.mult}倍にする`;
        break;
      }
      s = `${t}の${MOD_LABEL[sk.stat]}を${sk.mult}倍にする(${sk.turns}ターン・${sk.sure ? '必ず効く' : chanceNote(sk.chance)})`; break;
    case 'poison': {
      const d = BALANCE.dots[sk.dot || 'poison'];
      const extra = sk.dot === 'devour' ? '。与えたぶん自分が回復' : '';
      const p = `${d.name}にする(${sk.turns ?? d.turns}ターン、毎ターンかけた人の攻撃×${d.ratio}のダメージ・重ねがけできる${extra}・${sk.sure ? '必ず効く' : chanceNote(sk.chance)})`;
      s = sk.power ? `${t}に威力${sk.power}の攻撃。${p}` : `${t}を${p}`;
      break;
    }
    case 'guard': s = `このターン、他の味方への${sk.wide ? '単体攻撃と全体攻撃' : '単体攻撃'}(毒などの技も)を代わりに受ける${sk.takeMult && sk.takeMult !== 1 ? `。受けるダメージは${sk.takeMult}倍` : ''}${sk.first ? '。この技は誰よりも先に動く' : ''}`; break;
    case 'counter': s = `このターン、単体攻撃を受けたら威力${BALANCE.counterPower}で反撃`; break;
    case 'gauge': s = `${t}の必殺ゲージを${sk.amount}増やす`; break;
    case 'mp': s = `${t}のMPを${sk.amount}回復`; break;
    case 'healBlock': s = `${t}に回復無効化(${sk.turns}ターン・必中)`; break;
    case 'catalyst': s = `${t}に継続ダメージをもう1回与える`; break;
    case 'extendDots': s = `${t}の継続ダメージを${sk.amount}ターン長く続かせる`; break;
    default: s = t;
  }
  if (sk.perSpot) s = t + 'に索敵を' + sk.spots + '個付けてから、威力' + sk.power + '×索敵の数で攻撃';
  else if (sk.spots && sk.kind === 'attack' && sk.target === 'enemyAll') s = t + 'に索敵を' + sk.spots + '個付けてから、威力' + sk.power + 'の攻撃';
  else if (sk.spots) s += '。索敵を' + sk.spots + '個付ける';
  if (sk.spotBonus) s += '。索敵1個につき威力+' + sk.spotBonus;
  if (sk.markFirst) s = BALANCE.dog.markTurns + 'ターンのマーキングを付けてから、' + s;
  if (sk.mark) s += '。' + BALANCE.dog.markTurns + 'ターンのマーキングを付ける';
  if (sk.stealOne) s = `敵1体の強化をランダムに1つ奪い、攻撃が最も高い味方に渡す。強化がなければ威力${sk.power}の攻撃をして、その味方の攻撃を${BALANCE.advanceTurns}ターン×${BALANCE.advanceMult}`;
  if (sk.wall) s += `。回数は前のターンに受けた攻撃の数＋1回で、最大${BALANCE.wallMaxHits}回`;
  if (sk.homeRun) s += `。使う時に自分のHPが最大HPの${pct(BALANCE.homeRunHp)}以下なら威力${BALANCE.homeRunPower}`;
  if (sk.kind === 'finePlay') s = `先に動き、このターン味方1体が敵の攻撃で受けるダメージ×${BALANCE.finePlayTake}。自分も選べる。1試合${BALANCE.finePlayLimit}回まで`;
  if (sk.markOnCrit) s += 'を' + sk.hits + '回。会心のたびに' + sk.markOnCrit + 'ターンのマーキングを付ける';
  if (sk.dogHit) s = 'アレンが' + s;
  if (sk.keepsake) s += '。相手の残り香1つにつき威力が1.2倍になる';
  if (sk.selfCost) s += '。攻撃後に最大HPの' + pct(sk.selfCost) + 'を失う。これで倒れることもある';
  const caffeine = sk.caffeine ? [`${BALANCE.caffeineLimit}回使うとカフェイン中毒(自分が${BALANCE.caffeineBlockTurns}ターン回復無効。中毒のあいだに使うと中毒が${BALANCE.caffeineExtend}ターン延びる)`] : [];
  return [s, ...(sk.also || []).map(describeSkill), ...caffeine].join('。');
}

// 必殺技の連携ボーナスの説明(無ければ null)
export const comboText = sk => (sk?.combo ? `連携ボーナス: ${sk.combo.text}` : null);

export function traitInfo(trait) {
  switch (trait) {
    case 'loyalDog': return { name: '忠犬', text: 'まつむらが倒れたとき、アレンが戦闘不能でなければ、代わりにアレンが戦闘不能になり、まつむらを最大HPの30%で復活させる' };
    // 逆鱗モードの特性(2026-12-25)。中身は BALANCE.dog の rageStat・rageTake と、回復しない決まり
    case 'fury': return { name: '怒髪天', text: `HP・MPを含む全ステータスが${BALANCE.dog.rageStat}倍。受けるダメージが${BALANCE.dog.rageTake}倍（継続被ダメ含む）。HP回復無効` };
    case 'redeliver': return { name: '再配達', text: '倒れたとき、まだ届いていない荷物がその場ですべて届く' };
    case 'reviveOnce': return { name: '一度だけ復活', text: `一度だけ、倒れてもHP${pct(BALANCE.reviveRatio)}で立ち上がる` };
    case 'poisonImmune': return { name: '毒無効', text: '毒にならない' };
    case 'counterChance': return { name: '反撃', text: `単体攻撃を受けると${pct(BALANCE.counterTraitChance)}の確率で反撃する` };
    case 'regen': return { name: '再生', text: `ターンの終わりにHPを最大の${pct(BALANCE.regenRatio)}回復する` };
    case 'rounds': return { name: '回診', text: `ターンの終わりに、HPの割合が一番低い味方のHPを、その味方の最大の${pct(BALANCE.roundsRatio)}回復する` };
    case 'blessing': return { name: '祝福', text: '受けるダメージが' + BALANCE.blessingTake + '倍' };
    case 'tough': return { name: 'タフネス', text: `受ける継続ダメージが${pct(BALANCE.toughRatio)}になる` };
    case 'cleanse': return { name: '浄化', text: '生きている間、味方の継続ダメージが1ターン早く切れる' };
    case 'anchor': return { name: 'アンカー', text: `技を選ぶとき「最後に動く」にすると、全員の後に動いてダメージが${BALANCE.anchorMult}倍` };
    case 'speedStar': return { name: 'スピードスター', text: `毎ターン${pct(BALANCE.speedStarChance)}の確率で、素早さに関係なく先に動く` };
    case 'fielder': return { name: '守備職人', text: `敵の全体攻撃で受けるダメージ×${BALANCE.fielderTake}` };
    case 'holyLight': return { name: '聖なる光', text: `攻撃の技(必殺技を除く)のあと、${pct(BALANCE.holyChance)}の確率で同じ技をもう1回` };
    case 'small': return { name: 'スモール', text: `ターンの始めにHPが最大の${pct(BALANCE.smallHp)}以上なら、技を2つ選んで続けて2回動く` };
    case 'prepared': return { name: '予習済み', text: `試合開始時、味方全員の必殺ゲージが+${BALANCE.preparedGauge}` };
    case 'transfer': return { name: '乗り換え上手', text: 'ターンの始めに、自分の弱体か回復無効をランダムに1つ解く' };
    case 'mpRegen': return { name: 'MP回復+', text: `ターン終了時のMP回復が${BALANCE.mpRegenTrait}` };
    default: return null;
  }
}

export function statLines(unit) {
  return Object.entries(STAT_LABEL).map(([key, label]) => ({
    key, label, base: unit.stats[key], now: Math.round(effectiveStat(unit, key)),
    mods: [
      ...(unit.rage ? [{ name: '逆鱗', mult: BALANCE.dog.rageStat }] : []),
      ...(unit.mods || []).filter(m => m.stat === key).map(m => ({ mult: m.mult, turns: m.turns })),
      // 索敵: 1個につき防御と集中×0.85。個数も出す(2026-12-26 ユーザー指摘: 3個あるのに1つしか書かれていない)
      ...((key === 'def' || key === 'foc') && unit.spots?.length ? [{ name: '索敵', mult: BALANCE.spot.mult, count: unit.spots.length }] : []),
    ],
  }));
}
