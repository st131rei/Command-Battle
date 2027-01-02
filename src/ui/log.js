import { MANAGERS } from '../data/managers.js';
import { getUnit } from '../battle/state.js';
import { BALANCE } from '../data/balance.js';
import { isBuff } from '../battle/damage.js';

const dotName = kind => BALANCE.dots[kind]?.name ?? '毒';

const STAT_NAMES = { atk: '攻撃力', def: '防御力', spd: '素早さ', foc: '集中力', gauge: '必殺ゲージの上昇量', cut: '受けるダメージ' };
// 「〜が上がった」の文。被ダメ軽減は強化なら「減った」
function modText(stats, up) {
  const names = stats.filter(s => s !== 'cut').map(s => STAT_NAMES[s] || s);
  return [...(names.length ? [`${[...new Set(names)].join('・')}が${up ? '上がった' : '下がった'}`] : []),
    ...(stats.includes('cut') ? [`受けるダメージが${up ? '減った' : '増えた'}`] : [])].join('、');
}

// サドンデスの見出し
export const lateTitle = e => (e.first ? 'サドンデス！' : e.last ? '最終ターン！' : '');
// 20ターンの判定の文(自分から見た数)
function judgeText(e, mySide) {
  const [me, them] = mySide === 'B' ? [e.b, e.a] : [e.a, e.b];
  const head = `${BALANCE.lastTurn}ターン終了！`;
  if (e.by === 'down') return `${head}倒した数で判定(自分 ${me} 対 相手 ${them})`;
  if (e.by === 'hp') return `${head}残り体力で判定(自分 ${me} 対 相手 ${them})`;
  return `${head}引き分け`;
}

// まとめたコマ(複数の対象への同じ効果)の1行。例: 「相手の3人に ダメージ」「味方3人の攻撃力が上がった」
export function formatGroup(g, state, mySide) {
  const e0 = g[0], ids = [...new Set(g.map(e => (e.type === 'damage' ? e.target : e.unit)))];
  const sides = new Set(ids.map(id => getUnit(state, id)?.side));
  const one = getUnit(state, ids[0]);
  const who = ids.length === 1 ? (one ? (one.side === mySide ? '' : '相手の') + one.name : '?') : sides.size > 1 ? `${ids.length}人` : sides.has(mySide) ? `味方${ids.length}人` : `相手の${ids.length}人`;
  const line = (text, kind) => ({ text, kind });
  switch (e0.type) {
    case 'damage': {
      const crit = g.some(e => e.crit);
      return line(`${crit ? '会心! ' : ''}${who}に ${g.map(e => e.amount).join('・')} ダメージ`, crit ? 'crit' : 'damage');
    }
    case 'mark': return line(`${who}にマーキング 🐾`, 'info');
    case 'spot': return line(`${who}に索敵 🎯`, 'info');
    case 'heal': return line(`${who}の HP が回復`, 'good');
    case 'cure': return line(`${who}の継続ダメージが治った`, 'good');
    case 'soften': return line(`${who}の毒・やけどの効果量が半減した`, 'good');
    case 'mod': {
      const up = isBuff(e0);
      return line(`${who}の${modText(g.map(e => e.stat), up)}`, up ? 'good' : 'bad');
    }
    case 'status':
      if (e0.status === 'healBlock') return line(`${who}は回復できなくなった(${e0.turns}ターン)`, 'bad');
      return line(`${who}は${dotName(e0.status)}になった`, 'bad');
    default: return formatEvent(e0, state, mySide);
  }
}

// イベント1件 → ログ1行。表示しないイベント・未知のイベントは null
export function formatEvent(e, state, mySide) {
  const n = id => {
    const u = getUnit(state, id);
    if (!u) return '?';
    return (u.side === mySide ? '' : '相手の') + u.name;
  };
  const line = (text, kind) => ({ text, kind });
  switch (e.type) {
    case 'manager': return line(MANAGERS[e.id].name + '先生の' + e.skill + '!', 'info');
    case 'dogDamage': return line(`${e.crit ? '会心! ' : ''}アレンに ${e.amount} ダメージ`, e.crit ? 'crit' : 'damage');
    case 'dogHeal': return line(`アレンのHPが ${e.amount} 回復`, 'good');
    case 'dogFaint': return line(e.follow ? 'アレンもまつむらと一緒に戦線離脱!' : 'アレンは戦闘不能になった!', 'damage');
    case 'chase': return line('アレンの追撃!', 'action');
    case 'fetch': return line('アレン、取ってこい!', 'action');
    case 'spot': return line(`${n(e.unit)}に索敵 🎯×${e.count}`, 'info');
    case 'spotClear': return line(`${n(e.unit)}の索敵をすべて消費`, 'info');
    case 'ban': return line(`${n(e.unit)}の${e.skill}を2ターンBAN`, 'info');
    case 'banned': return line(`${n(e.unit)}の${e.skill}はBANで使えない`, 'info');
    case 'mark': return line(`${n(e.unit)}にマーキング 🐾${e.count}`, 'info');
    case 'stay': return line(`アレンはまて! 追撃強化 ${e.count}回目`, 'good');
    case 'rage': return line(n(e.unit) + 'が逆鱗モードに突入!', 'action');
    case 'keepsake': return line(`マーキング${e.count}個が残り香になった`, 'info');
    case 'selfDamage': return line(`${n(e.unit)}は反動でHPを${e.amount}失った`, 'damage');
    case 'parcel': return line(`${n(e.target)}へ発送！ ${e.delay}ターン後に到着`, 'info');
    case 'deliver': return line(`${n(e.target)}に荷物が届いた！`, 'info');
    case 'refuse': return line(`${n(e.actor)}が${n(e.target)}に${e.amount}ダメージを返した`, 'info');
    case 'lottery': return line(`${n(e.unit)}は${e.prize}等！ ${['', '必殺ゲージ満タン', '攻撃1.3倍', 'HP15%回復'][e.prize]}`, e.prize === 1 ? 'crit' : 'good');
    case 'action': return line(`${n(e.actor)}の「${e.name}」!`, 'action');
    case 'damage':
      return line(`${e.crit ? '会心! ' : ''}${n(e.target)}に ${e.amount} ダメージ`, e.crit ? 'crit' : 'damage');
    case 'dispel': return line(n(e.unit) + 'の強化を1つ解除');
    case 'stealBuffs': return line(n(e.actor) + 'が' + n(e.unit) + (e.one ? 'の強化を1つ奪った' : 'の強化をすべて奪った'));
    case 'revive': return line(n(e.unit) + 'がHP' + e.hp + 'で復活!', 'good');
    case 'heal': return line(`${n(e.unit)}の HP が ${e.amount} 回復`, 'good');
    case 'cure': return line(`${n(e.unit)}の継続ダメージが治った`, 'good');
    case 'soften': return line(`${n(e.unit)}の毒・やけどの効果量が半減した`, 'good');
    case 'extend': return line(`${n(e.unit)}の継続ダメージが長引いた`, 'bad');
    case 'caffeine':
      return e.extended ? line(`${n(e.unit)}のカフェイン中毒が長引いた`, 'bad') : e.addicted ? line(`${n(e.unit)}はカフェイン中毒になった`, 'bad') : line(`${n(e.unit)}のカフェイン ${e.count}/${BALANCE.caffeineLimit}`, 'info');
    case 'late': return line(`${lateTitle(e)}ダメージ量が${e.mult}倍になる！`, 'combo');
    case 'judge': return line(judgeText(e, mySide), 'combo');
    case 'timeUp': return line('時間切れ！', 'combo');
    case 'faint': return line(`${n(e.unit)}は倒れた`, 'bad');
    case 'exposed': return line('ボスの守りが崩れた!', 'combo');
    case 'mod': {
      const up = isBuff(e);
      return line(`${n(e.unit)}の${modText([e.stat], up)}`, up ? 'good' : 'bad');
    }
    case 'miss': return line(`${n(e.target)}には効かなかった`, 'info');
    case 'status':
      if (e.status === 'healBlock') return line(`${n(e.unit)}は回復できなくなった(${e.turns}ターン)`, 'bad');
      return BALANCE.dots[e.status] ? line(`${n(e.unit)}は${dotName(e.status)}になった`, 'bad') : null;
    case 'healBlocked': return line(`${n(e.unit)}は回復できない`, 'info');
    case 'noEffect': return line('しかし何も起きなかった', 'info');
    case 'mp': return e.drain != null ? line(`${n(e.unit)}のMPが${e.drain}減った`, 'info') : e.gain ? line(`${n(e.unit)}の MP が回復した`, 'good') : null;
    case 'dot': return line(`${n(e.unit)}は${dotName(e.kind)}で ${e.amount} ダメージ`, 'bad');
    case 'cover': return line(`${n(e.guard)}が${n(e.for)}をかばった`, 'info');
    case 'counter': return line(`${n(e.unit)}の反撃!`, 'action');
    case 'stance':
      if (e.stance === 'finePlay') return line(`${n(e.unit)}はファインプレーで受けるダメージが減った`, 'info');
      return line(e.stance === 'guard' ? `${n(e.unit)}は味方をかばう構え` : `${n(e.unit)}は反撃の構え`, 'info');
    case 'combo': return line(`${e.side === mySide ? '' : '相手の'}連携!`, 'combo');
    case 'comboBonus': return line(`${n(e.unit)}の連携ボーナス: ${e.text}`, 'friendship');
    case 'trait': {
      if (e.trait === 'loyalDog') return line(`忠犬アレンが身代わりに! ${n(e.unit)}がHP${e.hp}で復活!`, 'trait');
      if (e.trait === 'transfer') {
        const what = e.removed === 'healBlock' ? '回復無効' : `${STAT_NAMES[e.removed.stat] || e.removed.stat}ダウン`;
        return line(`${n(e.unit)}の特性:乗り換え上手 ${what}を解いた`, 'trait');
      }
      const t = {
        reviveOnce: '{u}は立ち上がった!', poisonImmune: '{u}は毒を受けつけない',
        counterChance: '{u}の特性:反撃', anchor: '{u}の特性:アンカー',
        speedStar: '{u}のスピードスター！',
        holyLight: '{u}の特性:聖なる光! もう一度', small: '{u}の特性:スモール! もう一度動く',
        mpRegen: '{u}の特性:MP回復+'
      }[e.trait];
      return t ? line(t.replace('{u}', n(e.unit)), 'trait') : null;
    }
    case 'end':
      return line(e.winner === 'draw' ? '引き分け' : e.winner === mySide ? '勝利!' : '敗北…', 'end');
    default: return null;
  }
}
