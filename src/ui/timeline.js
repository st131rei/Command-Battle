import { getUnit } from '../battle/state.js';
import { formatEvent, lateTitle } from './log.js';

// イベント列 → 時間つきの手順(beat)の列。画面はこれを順に再生するだけ
export const BEAT_MS = { lunge: 800, cutin: 1500, hit: 900, faint: 600, info: 700, end: 800, banner: 1800 };
// waitVoice の beat で声を待つ上限(beat の始まりから)。声が終わらない・届かないときの保険
export const VOICE_WAIT_MAX_MS = 6000;
// ×1 は声のある beat をすべて、×2 は必殺・倒れる・勝利だけ、声が鳴り終わるまで次へ進まない
const WAIT_CUES = new Set(['special', 'faint', 'victory']);

// beat の後、次へ進む時刻を決める: ms 経過と(voice があれば)声の終わりの遅いほう。上限は VOICE_WAIT_MAX_MS
// 返り値の関数で取り消す(スキップ・画面破棄)
export function scheduleBeat(ms, voice, next, timers = { set: (f, t) => setTimeout(f, t), clear: id => clearTimeout(id) }) {
  let live = true, elapsed = false, done = !voice, t = null;
  const go = () => { if (!live) return; live = false; timers.clear(t); next(); };
  t = timers.set(() => {
    elapsed = true;
    if (done) go(); else t = timers.set(go, Math.max(0, VOICE_WAIT_MAX_MS - ms));
  }, ms);
  voice?.onEnd(() => { done = true; if (elapsed) go(); });
  return () => { live = false; timers.clear(t); };
}

const STAT_SHORT = { atk: '攻', def: '防', spd: '速', foc: '集', gauge: 'ゲ' };
const DOT_NAME = { poison: '毒', bruise: '打撲', shock: '電気', devour: '食撃', burn: 'やけど' };
export const isDotBadge = b => b.startsWith('回復×') || Object.values(DOT_NAME).some(n => b.startsWith(n));

export function badgesOf(unit) {
  const out = (unit.mods || []).map(m => (STAT_SHORT[m.stat] || m.stat) + (m.mult > 1 ? '↑' : '↓') + (m.turns ?? ''));
  // 継続ダメージ: 種類ごとに重なった数(1つなら名前だけ)
  const count = {};
  for (const d of unit.alive === false ? [] : unit.dots || []) count[d.kind] = (count[d.kind] || 0) + 1;
  for (const [kind, n] of Object.entries(count)) out.push(DOT_NAME[kind] + (n > 1 ? `×${n}` : ''));
  if (unit.alive !== false && unit.healBlock > 0) out.push(`回復×${unit.healBlock}`);
  return out;
}

export function buildTimeline(events, state, mySide, speed = 1) {
  const work = structuredClone(state);
  const beats = [];
  const turns = {};           // 声の交互: `${unit}:${種類}` → 回数
  let variant = 'special';    // 次の必殺 action のカットインの種類
  let inSpecial = false;      // 直前の action が必殺か(被弾の効果音を強くする)
  let voiced = false;         // 直前の行動で攻撃側が声を出したか(出したなら被弾の声は重ねない)
  let lastActor = null;       // 最後に行動したキャラ(勝利の声に使う)
  // head: キャラ1人の行動(またはターンの終わりの継続ダメージ・決着)の始まりの beat。
  // 練習のタップでは、今の行動の残りを飛ばして次の head から再生する
  let pendingHead = false, leadIn = false, prevType = null;
  const LEAD_IN_TRAITS = new Set(['anchor', 'small']);   // 行動の前に出る特性の知らせ

  const u = id => getUnit(work, id);
  const voice = (id, cue) => ({ friend: u(id).friend, cue });
  const alt = (id, kind) => {
    const k = `${id}:${kind}`;
    turns[k] = (turns[k] || 0) + 1;
    return voice(id, `${kind}${turns[k] % 2 ? 1 : 2}`);
  };
  const set = (id, fields) => { Object.assign(u(id), fields); return { unit: id, set: structuredClone(fields) }; };
  const push = (e, ms, rest) => {
    const b = {
      ms: Math.round(ms / speed), line: formatEvent(e, work, mySide),
      fx: [], patch: [], voice: null, se: null, ...rest,
    };
    if (pendingHead) { b.head = true; pendingHead = false; }
    b.waitVoice = !!b.voice && (speed === 1 || WAIT_CUES.has(b.voice.cue));
    beats.push(b);
  };

  for (const e of events) {
    const lead = e.type === 'combo' || e.type === 'friendship' || e.type === 'synergy' || (e.type === 'trait' && LEAD_IN_TRAITS.has(e.trait));
    const starts = lead || e.type === 'action' || e.type === 'late' || e.type === 'judge' || e.type === 'end' || (e.type === 'dot' && prevType !== 'dot');
    if (starts && !leadIn) pendingHead = true;
    leadIn = lead;
    prevType = e.type;
    if (e.type === 'action') lastActor = e.actor;
    if (e.type === 'counter') lastActor = e.unit;
    switch (e.type) {
      case 'combo': if (variant !== 'friendship') variant = 'combo'; break;
      case 'friendship': variant = 'friendship'; break;
      case 'action': {
        voiced = true;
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
          voice: voiced ? null : alt(e.target, 'damage'),
          se: e.crit || inSpecial ? 'se-hit-strong' : 'se-hit',
        });
        break;
      case 'dot':
        push(e, BEAT_MS.hit, {
          fx: [{ type: 'shake', unit: e.unit }, { type: 'number', unit: e.unit, amount: e.amount, kind: 'poison' }],
          patch: [set(e.unit, { hp: e.hp, dots: e.dots })],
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
        push(e, BEAT_MS.info, { patch: [set(e.unit, { dots: [] })], se: 'se-heal' });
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
          patch: [set(e.unit, e.status === 'healBlock' ? { healBlock: e.turns } : { dots: e.dots })], se: 'se-debuff',
        });
        break;
      case 'gauge':
        beats.push({ ms: 0, line: null, fx: [], patch: [set(e.unit, { gauge: e.value })], voice: null, se: null, waitVoice: false });
        break;
      case 'mp':   // MP 回復。ターンの終わりの回復は表示だけ更新、技(相乗効果)の回復は1行出す
        if (e.gain) push(e, BEAT_MS.info, { patch: [set(e.unit, { mp: e.mp })], se: 'se-heal' });
        else beats.push({ ms: 0, line: null, fx: [], patch: [set(e.unit, { mp: e.mp })], voice: null, se: null, waitVoice: false });
        break;
      case 'synergy':
        push(e, BEAT_MS.info, { se: 'se-combo' });
        break;
      case 'healBlocked': case 'noEffect':
        push(e, BEAT_MS.info, {});
        break;
      case 'end': {
        // 勝利の声: 最後に行動したキャラ(勝った側で生きていれば)。それ以外は勝った側で生き残っている先頭
        const last = lastActor && u(lastActor);
        const winner = e.winner === 'draw' ? null
          : last && last.side === e.winner && last.alive ? last
          : work.units.find(x => x.side === e.winner && x.alive);
        push(e, BEAT_MS.end, { voice: winner ? voice(winner.id, 'victory') : null });
        break;
      }
      case 'counter':
        voiced = false;
        push(e, BEAT_MS.info, { fx: [{ type: 'lunge', unit: e.unit }] });
        break;
      case 'late': {   // サドンデス: 画面の真ん中に大きく
        const title = lateTitle(e);
        push(e, BEAT_MS.banner, { fx: [{ type: 'banner', text: title || `ダメージ ${e.mult}倍！`, sub: `ダメージ量が${e.mult}倍になる！` }], se: 'se-cutin' });
        break;
      }
      case 'judge': {
        const [me, them] = mySide === 'B' ? [e.b, e.a] : [e.a, e.b];
        const sub = e.by === 'down' ? `倒した数 ${me} 対 ${them}` : e.by === 'hp' ? `残りの体力 ${me} 対 ${them}` : '引き分け';
        push(e, BEAT_MS.banner, { fx: [{ type: 'banner', text: '判定！', sub }], se: 'se-cutin' });
        break;
      }
      case 'miss': case 'cover': case 'stance':
        push(e, BEAT_MS.info, {});
        break;
      default: break;
    }
  }
  return beats;
}
