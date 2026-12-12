import { getUnit } from '../battle/state.js';

const STAT_NAMES = { atk: '攻撃力', def: '防御力', spd: '素早さ', foc: '集中力' };

// イベント1件 → ログ1行。表示しないイベント・未知のイベントは null
export function formatEvent(e, state, mySide) {
  const n = id => {
    const u = getUnit(state, id);
    if (!u) return '?';
    return (u.side === mySide ? '' : '相手の') + u.name;
  };
  const line = (text, kind) => ({ text, kind });
  switch (e.type) {
    case 'action': return line(`${n(e.actor)}の「${e.name}」!`, 'action');
    case 'damage':
      return line(`${e.crit ? '会心! ' : ''}${n(e.target)}に ${e.amount} ダメージ`, e.crit ? 'crit' : 'damage');
    case 'heal': return line(`${n(e.unit)}の HP が ${e.amount} 回復`, 'good');
    case 'cure': return line(`${n(e.unit)}の毒が治った`, 'good');
    case 'late': return line('長期戦! ここからダメージが毎ターン上がっていく', 'combo');
    case 'faint': return line(`${n(e.unit)}は倒れた`, 'bad');
    case 'mod': {
      const up = e.mult > 1;
      return line(`${n(e.unit)}の${STAT_NAMES[e.stat] || e.stat}が${up ? '上がった' : '下がった'}`, up ? 'good' : 'bad');
    }
    case 'miss': return line(`${n(e.target)}には効かなかった`, 'info');
    case 'status': return e.status === 'poison' ? line(`${n(e.unit)}は毒になった`, 'bad') : null;
    case 'poison': return line(`${n(e.unit)}は毒で ${e.amount} ダメージ`, 'bad');
    case 'cover': return line(`${n(e.guard)}が${n(e.for)}をかばった`, 'info');
    case 'counter': return line(`${n(e.unit)}の反撃!`, 'action');
    case 'stance':
      return line(e.stance === 'guard' ? `${n(e.unit)}は味方をかばう構え` : `${n(e.unit)}は反撃の構え`, 'info');
    case 'combo': return line(`${e.side === mySide ? '' : '相手の'}連携! ×${e.mult}`, 'combo');
    case 'friendship': {
      const theirs = getUnit(state, e.units[0])?.side !== mySide;
      return line(`${theirs ? '相手の' : ''}友情技「${e.name}」!`, 'friendship');
    }
    case 'trait': {
      const t = {
        reviveOnce: '{u}は立ち上がった!', poisonImmune: '{u}は毒を受けつけない',
        counterChance: '{u}の特性:反撃', firstStrike: '{u}の特性:先制'
      }[e.trait];
      return t ? line(t.replace('{u}', n(e.unit)), 'trait') : null;
    }
    case 'end':
      return line(e.winner === 'draw' ? '引き分け' : e.winner === mySide ? '勝利!' : '敗北…', 'end');
    default: return null;
  }
}
