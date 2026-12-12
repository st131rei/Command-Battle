import { getUnit } from '../battle/state.js';
import { formatEvent } from './log.js';

// イベント列 → 時間つきの手順(beat)の列。画面はこれを順に再生するだけ
export const BEAT_MS = { lunge: 500, cutin: 1500, hit: 700, faint: 600, info: 500, end: 800 };

const STAT_SHORT = { atk: '攻', def: '防', spd: '速', foc: '集' };

export function badgesOf(unit) {
  const out = (unit.mods || []).map(m => (STAT_SHORT[m.stat] || m.stat) + (m.mult > 1 ? '↑' : '↓'));
  if (unit.status?.poison > 0) out.push('毒');
  return out;
}

export function buildTimeline(events, state, mySide, speed = 1) {
  const work = structuredClone(state);
  const beats = [];
  const turns = {};           // 声の交互: `${unit}:${種類}` → 回数
  let variant = 'special';    // 次の必殺 action のカットインの種類
  let inSpecial = false;      // 直前の action が必殺か(被弾の効果音を強くする)

  const u = id => getUnit(work, id);
  const voice = (id, cue) => ({ friend: u(id).friend, cue });
  const alt = (id, kind) => {
    const k = `${id}:${kind}`;
    turns[k] = (turns[k] || 0) + 1;
    return voice(id, `${kind}${turns[k] % 2 ? 1 : 2}`);
  };
  const set = (id, fields) => { Object.assign(u(id), fields); return { unit: id, set: structuredClone(fields) }; };
  const push = (e, ms, rest) => {
    beats.push({
      ms: Math.round(ms / speed), line: formatEvent(e, work, mySide),
      fx: [], patch: [], voice: null, se: null, ...rest,
    });
  };

  for (const e of events) {
    switch (e.type) {
      case 'combo': if (variant !== 'friendship') variant = 'combo'; break;
      case 'friendship': variant = 'friendship'; break;
      case 'action': {
        if (e.skillIndex === 3) {
          inSpecial = true;
          push(e, BEAT_MS.cutin, {
            fx: [{ type: 'cutin', unit: e.actor, name: e.name, variant }],
            patch: e.mp == null ? [] : [set(e.actor, { mp: e.mp })],
            voice: voice(e.actor, 'special'),
            se: variant === 'special' ? 'se-cutin' : 'se-combo',
          });
          variant = 'special';
        } else {
          inSpecial = false;
          push(e, BEAT_MS.lunge, {
            fx: [{ type: 'lunge', unit: e.actor }],
            patch: e.mp == null ? [] : [set(e.actor, { mp: e.mp })],
            voice: alt(e.actor, 'attack'),
          });
        }
        break;
      }
      case 'damage':
        push(e, BEAT_MS.hit, {
          fx: [{ type: 'shake', unit: e.target }, { type: 'number', unit: e.target, amount: e.amount, kind: e.crit ? 'crit' : 'damage' }],
          patch: [set(e.target, { hp: e.hp })],
          voice: alt(e.target, 'damage'),
          se: e.crit || inSpecial ? 'se-hit-strong' : 'se-hit',
        });
        break;
      case 'poison':
        push(e, BEAT_MS.hit, {
          fx: [{ type: 'shake', unit: e.unit }, { type: 'number', unit: e.unit, amount: e.amount, kind: 'poison' }],
          patch: [set(e.unit, { hp: e.hp })],
          se: 'se-debuff',
        });
        break;
      case 'heal':
        push(e, BEAT_MS.hit, {
          fx: [{ type: 'number', unit: e.unit, amount: e.amount, kind: 'heal' }],
          patch: [set(e.unit, { hp: e.hp })],
          voice: voice(e.unit, 'heal'), se: 'se-heal',
        });
        break;
      case 'cure':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { status: { ...u(e.unit).status, poison: 0 } })], se: 'se-heal' });
        break;
      case 'faint':
        push(e, BEAT_MS.faint, {
          fx: [{ type: 'down', unit: e.unit }], patch: [set(e.unit, { alive: false })],
          voice: voice(e.unit, 'faint'), se: 'se-faint',
        });
        break;
      case 'trait':
        if (e.hp != null) {
          push(e, BEAT_MS.hit, {
            fx: [{ type: 'revive', unit: e.unit }, { type: 'number', unit: e.unit, amount: e.hp, kind: 'heal' }],
            patch: [set(e.unit, { hp: e.hp, alive: true })],
            voice: voice(e.unit, 'heal'), se: 'se-heal',
          });
        } else push(e, BEAT_MS.info, {});
        break;
      case 'mod': {
        const up = e.mult > 1;
        const mods = [...u(e.unit).mods, { stat: e.stat, mult: e.mult, turns: e.turns }];
        push(e, BEAT_MS.info, {
          patch: [set(e.unit, { mods })],
          voice: up ? voice(e.unit, 'heal') : null, se: up ? 'se-buff' : 'se-debuff',
        });
        break;
      }
      case 'status':
        push(e, BEAT_MS.info, {
          patch: [set(e.unit, { status: { ...u(e.unit).status, [e.status]: e.turns } })], se: 'se-debuff',
        });
        break;
      case 'gauge':
        beats.push({ ms: 0, line: null, fx: [], patch: [set(e.unit, { gauge: e.value })], voice: null, se: null });
        break;
      case 'end': {
        const winner = e.winner === 'draw' ? null : work.units.find(x => x.side === e.winner && x.alive);
        push(e, BEAT_MS.end, { voice: winner ? voice(winner.id, 'victory') : null });
        break;
      }
      case 'counter':
        push(e, BEAT_MS.info, { fx: [{ type: 'lunge', unit: e.unit }] });
        break;
      case 'miss': case 'cover': case 'stance': case 'late':
        push(e, BEAT_MS.info, {});
        break;
      default: break;
    }
  }
  return beats;
}
