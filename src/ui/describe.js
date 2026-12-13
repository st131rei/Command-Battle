import { BALANCE } from '../data/balance.js';
import { effectiveStat } from '../battle/damage.js';
import { POISON_TURNS } from '../battle/effects.js';

// 技・特性・ステータスの説明文。データから作るので、数値を直しても説明はずれない
export const TARGET_LABEL = { enemy: '敵1体', enemyAll: '敵全体', ally: '味方1体', allyAll: '味方全体', self: '自分' };
const STAT_LABEL = { atk: '攻撃', def: '防御', spd: '速さ', foc: '集中' };
const ALSO_LABEL = { attack: '攻撃', heal: '回復', buff: '強化', debuff: '弱体', poison: '毒', gauge: 'ゲージ', guard: 'かばう', counter: '反撃' };
const pct = x => `${Math.round(x * 100)}%`;
// 実際の判定(statusChance)と同じ範囲に収める
const clampChance = c => Math.min(BALANCE.statusChanceMax, Math.max(BALANCE.statusChanceMin, c));
const chanceNote = c => `基本確率${pct(clampChance(c))}、集中の差で上下`;

// 技ボタンの1行
export function skillSummary(sk) {
  const t = TARGET_LABEL[sk.target] ?? '';
  let s;
  switch (sk.kind) {
    case 'attack': s = `${t}・威力${sk.power}`; break;
    case 'heal': s = `${t}・HP${pct(sk.ratio)}回復${sk.cure ? '・毒治し' : ''}`; break;
    case 'buff': s = `${t}・${STAT_LABEL[sk.stat]}×${sk.mult}`; break;
    case 'debuff': s = `${t}・${STAT_LABEL[sk.stat]}×${sk.mult}・${pct(clampChance(sk.chance))}`; break;
    case 'poison': s = `${t}・${sk.power ? `威力${sk.power}・` : ''}毒${pct(clampChance(sk.chance))}`; break;
    case 'guard': s = '味方をかばう'; break;
    case 'counter': s = '反撃の構え'; break;
    case 'gauge': s = `${t}・ゲージ+${sk.amount}`; break;
    default: s = t;
  }
  const extra = [...new Set((sk.also || []).map(a => ALSO_LABEL[a.kind]).filter(Boolean))];
  return extra.length ? `${s} ${extra.map(x => '+' + x).join(' ')}` : s;
}

// 詳細画面の文。追加効果は「。」でつなぐ
export function describeSkill(sk) {
  const t = TARGET_LABEL[sk.target] ?? '';
  let s;
  switch (sk.kind) {
    case 'attack': s = `${t}に威力${sk.power}の攻撃`; break;
    case 'heal': s = `${t}のHPを最大の${pct(sk.ratio)}回復${sk.cure ? 'し、毒を治す' : ''}`; break;
    case 'buff': s = `${t}の${STAT_LABEL[sk.stat]}を${sk.mult}倍にする(${sk.turns}ターン)`; break;
    case 'debuff': s = `${t}の${STAT_LABEL[sk.stat]}を${sk.mult}倍にする(${sk.turns}ターン・${chanceNote(sk.chance)})`; break;
    case 'poison': {
      const p = `毒にする(${POISON_TURNS}ターン・${chanceNote(sk.chance)})`;
      s = sk.power ? `${t}に威力${sk.power}の攻撃。${p}` : `${t}を${p}`;
      break;
    }
    case 'guard': s = 'このターン、他の味方への単体攻撃(毒の技も)を代わりに受ける'; break;
    case 'counter': s = `このターン、単体攻撃を受けたら威力${BALANCE.counterPower}で反撃`; break;
    case 'gauge': s = `${t}の必殺ゲージを${sk.amount}増やす`; break;
    default: s = t;
  }
  return [s, ...(sk.also || []).map(describeSkill)].join('。');
}

export function traitInfo(trait) {
  switch (trait) {
    case 'reviveOnce': return { name: '一度だけ復活', text: `一度だけ、倒れてもHP${pct(BALANCE.reviveRatio)}で立ち上がる` };
    case 'poisonImmune': return { name: '毒無効', text: '毒にならない' };
    case 'counterChance': return { name: '反撃', text: `単体攻撃を受けると${pct(BALANCE.counterTraitChance)}の確率で反撃する` };
    case 'firstStrike': return { name: '先制', text: '通常の技では、速さに関係なく先に動く(必殺技どうしの順番は速さで決まる)' };
    case 'regen': return { name: '再生', text: `ターンの終わりにHPを最大の${pct(BALANCE.regenRatio)}回復する` };
    default: return null;
  }
}

export function statLines(unit) {
  return Object.entries(STAT_LABEL).map(([key, label]) => ({
    key, label, base: unit.stats[key], now: Math.round(effectiveStat(unit, key)),
    mods: (unit.mods || []).filter(m => m.stat === key).map(m => ({ mult: m.mult, turns: m.turns })),
  }));
}
