import { getUnit } from '../battle/state.js';
import { voiceOf } from '../data/characters.js';
import { formatEvent, formatGroup, lateTitle } from './log.js';
import { BALANCE } from '../data/balance.js';

// イベント列 → 時間つきの手順(beat)の列。画面はこれを順に再生するだけ
export const BEAT_MS = { lunge: 850, cutin: 1600, hit: 950, faint: 638, info: 750, end: 850, banner: 2250 };   // 2026-12-20 ダメージが読めるよう 2026-12-19 の 1.25 倍に(ユーザーの指示。1.2 倍は速く、1.4 倍は間延び。数字の表示は presets の 1.3 秒)
// waitVoice の beat で声を待つ上限(beat の始まりから)。声が終わらない・届かないときの保険
export const VOICE_WAIT_MAX_MS = 6000;
// 再生速度にかかわらず勝利の声だけ最後まで待つ
const WAIT_CUES = new Set(['victory']);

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

export function badgesOf(unit) {
  const out = (unit.mods || []).map(m => (STAT_SHORT[m.stat] || m.stat) + (m.mult > 1 ? '↑' : '↓') + (m.turns ?? ''));
  if (unit.stuns && unit.alive !== false) out.unshift('絶');
  if (unit.anger && unit.alive !== false) out.unshift('怒');
  if (unit.charging && unit.alive !== false) out.unshift('溜');
  // 継続ダメージ: 種類ごとに重なった数(1つなら名前だけ)
  const count = {};
  for (const d of unit.alive === false ? [] : unit.dots || []) count[d.kind] = (count[d.kind] || 0) + 1;
  for (const [kind, n] of Object.entries(count)) out.push(DOT_NAME[kind] + (n > 1 ? `×${n}` : ''));
  if (unit.alive !== false && unit.healBlock > 0) out.push(`回復×${unit.healBlock}`);
  return out;
}

// 状態マーク(丸1つ): label は丸の中の字、sub は右下の小さな数字(残りターン・重なった数)、cls は色
const DOT_ICON = { poison: '毒', bruise: '打', shock: '電', devour: '食', burn: '炎' };
// shown を渡すと、このキャラ宛ての荷物も丸で出す。BAN・荷物も別の札にせず、同じ丸の並びにまとめる(2026-12-27 ユーザー指示: 重なって崩れないように)
export function iconsOf(unit, shown = null) {
  if (unit.alive === false) return [];
  const groups = new Map();
  for (const m of unit.mods || []) {
    const up = m.mult > 1;
    const key = m.stat + ':' + up;
    if (!groups.has(key)) groups.set(key, { stat: m.stat, up, turns: '', n: 0 });
    const group = groups.get(key);
    group.n++;
    if (m.turns != null) group.turns = Math.max(group.turns, m.turns);
  }
  const out = Array.from(groups.values(), ({ stat, up, turns, n }) => ({
    label: STAT_SHORT[stat] || stat, arrow: (up ? '▲' : '▼') + turns,
    sub: n > 1 ? `×${n}` : '', cls: up ? 'up' : 'down',
  }));
  if (unit.stuns) out.unshift({ label: '絶', sub: '', cls: 'down' });
  if (unit.anger) out.unshift({ label: '怒', sub: '', cls: 'up' });
  if (unit.charging) out.unshift({ label: '溜', sub: '', cls: 'up' });
  const count = {};
  for (const d of unit.dots || []) count[d.kind] = (count[d.kind] || 0) + 1;
  for (const [kind, n] of Object.entries(count)) out.push({ label: DOT_ICON[kind] || '毒', arrow: '', sub: n > 1 ? `×${n}` : '', cls: `dot ${kind}` });
  if (unit.healBlock > 0) out.push({ label: '癒', arrow: '✕', sub: unit.healBlock, cls: 'block' });
  if (unit.caffeine > 0) out.push({ label: 'カ', arrow: '', sub: `${unit.caffeine}/${BALANCE.caffeineLimit}`, cls: 'caffeine' });
  if (unit.spots?.length) out.push({ label: '🎯', arrow: unit.spots.every(s => s.turns === unit.spots[0].turns) ? String(unit.spots[0].turns) : '', sub: '×' + unit.spots.length, cls: 'spot' });
  const marks = unit.marks ?? [];
  const timed = marks.filter(m => !m.keep);
  const kept = marks.length - timed.length;
  if (timed.length) out.push({ label: '🐾', arrow: String(Math.max(...timed.map(m => m.turns))), sub: `×${timed.length}`, cls: 'mark' });
  if (kept) out.push({ label: '🐾', arrow: '香', sub: `×${kept}`, cls: 'mark' });
  if (unit.ban) out.push({ label: '封', arrow: String(unit.ban.turns), sub: '', cls: 'ban' });
  const parcels = (shown?.parcels ?? []).filter(p => p.to === unit.id);
  if (parcels.length) out.push({ label: '📦', arrow: String(Math.max(0, Math.min(...parcels.map(p => p.due - shown.turn)))), sub: parcels.length > 1 ? `×${parcels.length}` : '', cls: 'parcel' });
  return out;
}
// 4つまで表示。それより多いときは page(2秒ごとに +1)で4つずつ切り替える
const ICONS_PER_PAGE = 4;
export function iconPage(list, page) {
  if (list.length <= ICONS_PER_PAGE) return list;
  const pages = Math.ceil(list.length / ICONS_PER_PAGE), p = page % pages;
  return list.slice(p * ICONS_PER_PAGE, p * ICONS_PER_PAGE + ICONS_PER_PAGE);
}

export function buildTimeline(events, state, mySide, speed = 1) {
  const work = structuredClone(state);
  const beats = [];
  const turns = {};           // 声の交互: `${unit}:${種類}` → 回数
  let variant = 'special';    // 次の必殺 action のカットインの種類
  let inSpecial = false;      // 直前の action が必殺か(被弾の効果音を強くする)
  let lastActor = null;       // 最後に行動したキャラ(勝利の声に使う)
  // head: キャラ1人の行動(またはターンの終わりの継続ダメージ・決着)の始まりの beat。
  // 練習のタップでは、今の行動の残りを飛ばして次の head から再生する
  let pendingHead = false, leadIn = false, prevType = null;
  const LEAD_IN_TRAITS = new Set(['anchor', 'small']);   // 行動の前に出る特性の知らせ

  const u = id => getUnit(work, id);
  const voice = (id, cue) => ({ friend: voiceOf(u(id)), cue });   // friend = 声のフォルダ(限定キャラは別の声)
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
    b.waitVoice = !!b.voice && WAIT_CUES.has(b.voice.cue);
    beats.push(b);
  };

  const modPatch = e => set(e.unit, { mods: [...u(e.unit).mods, { stat: e.stat, mult: e.mult, turns: e.turns }] });
  const statusPatch = e => set(e.unit, e.status === 'healBlock' ? { healBlock: e.turns } : { dots: e.dots });
  // まとめたコマ: 全員に同時に効果。声は出さない。ログの1行はまとめた文、履歴には1人ずつの行
  const pushGroup = g => {
    const e0 = g[0], t = e0.type;
    if (pendingHead) pendingHead = false;
    const fx = [], patch = [];
    for (const e of g) {
      if (t === 'damage') { fx.push({ type: 'shake', unit: e.target }, { type: 'number', unit: e.target, amount: e.amount, kind: e.crit ? 'crit' : 'damage' }); patch.push(set(e.target, { hp: e.hp })); }
      if (t === 'heal') { fx.push({ type: 'number', unit: e.unit, amount: e.amount, kind: 'heal' }); patch.push(set(e.unit, { hp: e.hp })); }
      if (t === 'cure') { fx.push({ type: 'aura', unit: e.unit, dir: 'up' }); patch.push(set(e.unit, { dots: [] })); }
      if (t === 'soften') { fx.push({ type: 'aura', unit: e.unit, dir: 'up' }); patch.push(set(e.unit, { dots: e.dots })); }
      if (t === 'mod') { fx.push({ type: 'aura', unit: e.unit, dir: e.mult > 1 ? 'up' : 'down' }); patch.push(modPatch(e)); }
      if (t === 'status') { fx.push({ type: 'aura', unit: e.unit, dir: 'down' }); patch.push(statusPatch(e)); }
      if (t === 'spot') patch.push(set(e.unit, { spots: Array.from({ length: e.count ?? 0 }, () => ({ turns: BALANCE.spot.turns })) }));
      if (t === 'mark') patch.push(set(e.unit, { marks: [...(u(e.unit).marks ?? []), { owner: e.owner, turns: e.turns }] }));
    }
    const se = t === 'mark' || t === 'spot' ? null : t === 'damage' ? (g.some(e => e.crit) || inSpecial ? 'se-hit-strong' : 'se-hit')
      : t === 'heal' || t === 'cure' || t === 'soften' ? 'se-heal' : t === 'mod' && e0.mult > 1 ? 'se-buff' : 'se-debuff';
    beats.push({
      ms: Math.round((t === 'damage' || t === 'heal' ? BEAT_MS.hit : BEAT_MS.info) / speed),
      line: formatGroup(g, work, mySide), history: g.map(e => formatEvent(e, work, mySide)).filter(Boolean),
      fx, patch, voice: null, se, waitVoice: false,
    });
    prevType = t;
  };

  // 複数の対象への同じ種類の効果(全体攻撃・全体回復・全体強化など)は1コマにまとめて同時に見せる。
  // 間に挟まる倒れる・ゲージなどは、まとめたコマの後ろに回す
  const queue = groupEvents(events);
  for (const item of queue) {
    if (item.group) { pushGroup(item.group); continue; }
    const e = item;
    const lead = e.type === 'combo' || e.type === 'comboBonus' || (e.type === 'trait' && LEAD_IN_TRAITS.has(e.trait));
    const starts = lead || e.type === 'charge' || e.type === 'action' || e.type === 'late' || e.type === 'judge' || e.type === 'timeUp' || e.type === 'end' || (e.type === 'dot' && prevType !== 'dot');
    if (starts && !leadIn) pendingHead = true;
    leadIn = lead;
    prevType = e.type;
    if (e.type === 'action') lastActor = e.actor;
    if (e.type === 'counter') lastActor = e.unit;
    switch (e.type) {
      case 'dogDamage': case 'dogHeal': case 'dogFaint': {
        const faint = e.type === 'dogFaint';
        const dog = { ...u(e.owner).dog, hp: faint ? 0 : e.hp };
        if (faint) dog.alive = false;
        push(e, BEAT_MS.hit, { patch: [set(e.owner, { dog })], voice: faint ? voice(e.owner, 'allen-faint') : null });
        break;
      }
      case 'spot': case 'spotClear':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { spots: Array.from({ length: e.count ?? 0 }, () => ({ turns: BALANCE.spot.turns })) })] });
        break;
      case 'ban':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { ban: { skill: e.skill, turns: BALANCE.banTurns } })] });
        break;
      case 'banned':
        push(e, BEAT_MS.info);
        break;
      case 'mark':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { marks: [...(u(e.unit).marks ?? []), { owner: e.owner, turns: e.turns }] })] });
        break;
      case 'keepsake':
        push(e, BEAT_MS.info, { patch: work.units.filter(t => t.marks?.some(m => m.owner === e.owner))
          .map(t => set(t.id, { marks: t.marks.map(m => m.owner === e.owner ? { ...m, keep: true } : m) })) });
        break;
      case 'chase': case 'fetch':
        // 同時の追撃(続けて並んだ追撃の知らせ)は1コマにまとめる。ダメージは次のまとめたコマで全員同時に
        if (e.type === 'chase' && beats.at(-1)?.chase) break;
        push(e, BEAT_MS.info, { voice: voice(e.owner, 'allen-chase'), chase: e.type === 'chase' });
        break;
      case 'stay':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { stay: e.count })] });
        break;
      case 'rage':
        push(e, BEAT_MS.hit, { patch: [set(e.unit, { rage: true, ...(e.stats ? { stats: e.stats, hp: e.hp, mp: e.mp } : {}) })], voice: voice(e.unit, 'rage') });   // HP・MP の逆鱗の倍率もその場で出す
        break;
      case 'selfDamage':
        push(e, BEAT_MS.hit, { patch: [set(e.unit, { hp: e.hp })], fx: [{ type: 'number', unit: e.unit, amount: e.amount, kind: 'damage' }] });
        break;
      case 'parcel':
      case 'deliver':
        push(e, BEAT_MS.info, { parcel: e });
        break;
      case 'refuse': {
        const a = u(e.actor), t = u(e.target), m = e.moved;
        push(e, BEAT_MS.info, { patch: [
          set(a.id, { mods: a.mods.filter(x => x.mult >= 1), healBlock: 0, dots: [] }),
          set(t.id, { mods: t.mods.concat(m.mods), healBlock: Math.max(t.healBlock, m.healBlock), dots: t.dots.concat(m.dots) }),
        ] });
        break;
      }
      case 'lottery':
        push(e, e.prize === 1 ? BEAT_MS.banner : BEAT_MS.info, {
          fx: e.prize === 1 ? [{ type: 'banner', text: '年賀くじ 1等！', sub: u(e.unit).name + 'の必殺ゲージ満タン！' }] : [],
        });
        break;
      case 'combo': variant = 'combo'; break;
      case 'charge':
        lastActor = e.unit;
        push(e, BEAT_MS.info, { patch: [set(e.unit, { charging: true })], fx: [{ type: 'aura', unit: e.unit, dir: 'up' }], se: 'se-buff' });
        break;
      case 'stun':
      case 'stunned':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { charging: false, stuns: e.stuns })] });
        break;
      case 'anger':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { anger: e.anger })] });
        break;
      case 'flinch':
      case 'exhausted':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { mods: [...u(e.unit).mods, e.mod] })], fx: [{ type: 'aura', unit: e.unit, dir: 'down' }], se: 'se-debuff' });
        break;
      case 'action': {
        if (e.skillIndex === 3) {
          inSpecial = true;
          push(e, BEAT_MS.cutin, {
            fx: [{ type: 'cutin', unit: e.actor, name: e.name, variant }],
            patch: e.mp == null ? [] : [set(e.actor, { mp: e.mp })],
            voice: voice(e.actor, u(e.actor).rage ? 'rage-special' : 'special'),
            se: variant === 'special' ? 'se-cutin' : 'se-combo',
          });
          variant = 'special';
        } else {
          inSpecial = false;
          push(e, BEAT_MS.lunge, {
            fx: [{ type: 'lunge', unit: e.actor }],
            patch: e.mp == null ? [] : [set(e.actor, { mp: e.mp, ...(e.raidStrike ? { charging: false } : {}) })],
            voice: u(e.actor).rage ? alt(e.actor, 'rage-attack')
              : u(e.actor).dog && e.skillIndex === 2 ? voice(e.actor, 'allen-howl')
              : u(e.actor).dog && e.name === 'まて' ? voice(e.actor, 'heal') : alt(e.actor, 'attack'),   // まて: 「よし、まてだ。いい子だぞ。」
          });
        }
        break;
      }
      case 'damage':   // 声は行動したキャラだけ(受けた側は喋らない)
        push(e, BEAT_MS.hit, {
          fx: [{ type: 'shake', unit: e.target }, { type: 'number', unit: e.target, amount: e.amount, kind: e.crit ? 'crit' : 'damage' }],
          patch: [set(e.target, { hp: e.hp })],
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
          se: 'se-heal',
        });
        break;
      case 'cure':
        push(e, BEAT_MS.info, { fx: [{ type: 'aura', unit: e.unit, dir: 'up' }], patch: [set(e.unit, { dots: [] })], se: 'se-heal' });
        break;
      case 'soften':
        push(e, BEAT_MS.info, { fx: [{ type: 'aura', unit: e.unit, dir: 'up' }], patch: [set(e.unit, { dots: e.dots })], se: 'se-heal' });
        break;
      case 'extend':
        push(e, BEAT_MS.info, { fx: [{ type: 'aura', unit: e.unit, dir: 'down' }], patch: [set(e.unit, { dots: e.dots })], se: 'se-debuff' });
        break;
      case 'caffeine':
        push(e, BEAT_MS.info, { patch: [set(e.unit, { caffeine: e.count, addicted: !!e.addicted })], se: e.addicted ? 'se-debuff' : null });
        break;
      case 'faint':
        push(e, BEAT_MS.faint, {
          fx: [{ type: 'down', unit: e.unit }], patch: [set(e.unit, { alive: false })],
          voice: voice(e.unit, 'faint'), se: 'se-faint',
        });
        break;
      case 'dispel': case 'stealBuffs':
        push(e, BEAT_MS.info, { fx: [{ type: 'aura', unit: e.unit, dir: 'down' }], patch: [set(e.unit, { mods: e.mods })], se: 'se-debuff' });
        break;
      case 'revive':
      case 'trait':
        if (e.trait === 'transfer') {
          push(e, BEAT_MS.info, { fx: [{ type: 'aura', unit: e.unit, dir: 'up' }], patch: [set(e.unit, { mods: e.mods, healBlock: e.healBlock })], se: 'se-buff' });
        } else if (e.hp != null) {
          push(e, BEAT_MS.hit, {
            fx: [{ type: 'revive', unit: e.unit }, { type: 'number', unit: e.unit, amount: e.hp, kind: 'heal' }],
            patch: [set(e.unit, { hp: e.hp, alive: true, ...(e.type === 'revive' ? { dots: [], mods: [], spots: undefined, marks: undefined, ban: undefined, healBlock: 0, addicted: false, caffeine: 0 } : {}) })],
            se: 'se-heal',
          });
        } else push(e, BEAT_MS.info, {});
        break;
      case 'mod': {   // 良い変化は赤い線が上がる、悪い変化は青い線が下がる(aura)
        const up = e.mult > 1;
        push(e, BEAT_MS.info, { fx: [{ type: 'aura', unit: e.unit, dir: up ? 'up' : 'down' }], patch: [modPatch(e)], se: up ? 'se-buff' : 'se-debuff' });
        break;
      }
      case 'status':
        push(e, BEAT_MS.info, { fx: [{ type: 'aura', unit: e.unit, dir: 'down' }], patch: [statusPatch(e)], se: 'se-debuff' });
        break;
      case 'gauge':
        beats.push({ ms: 0, line: null, fx: [], patch: [set(e.unit, { gauge: e.value })], voice: null, se: null, waitVoice: false });
        break;
      case 'mp':   // MP 回復。ターンの終わりの回復は表示だけ更新、技(相乗効果)の回復は1行出す
        if (e.drain != null) push(e, BEAT_MS.info, { patch: [set(e.unit, { mp: e.mp })] });
        else if (e.gain) push(e, BEAT_MS.info, { patch: [set(e.unit, { mp: e.mp })], se: 'se-heal' });
        else beats.push({ ms: 0, line: null, fx: [], patch: [set(e.unit, { mp: e.mp })], voice: null, se: null, waitVoice: false });
        break;
      case 'comboBonus':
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
        push(e, BEAT_MS.end, { voice: winner ? voice(winner.id, winner.rage ? 'rage-victory' : 'victory') : null });
        break;
      }
      case 'counter':   // 反撃も行動なので、反撃したキャラが喋る
        lastActor = e.unit;
        push(e, BEAT_MS.info, { fx: [{ type: 'lunge', unit: e.unit }], voice: alt(e.unit, 'attack') });
        break;
      case 'late': {   // サドンデス: 画面の真ん中に大きく
        const title = lateTitle(e);
        push(e, BEAT_MS.banner, { fx: [{ type: 'banner', text: title || `ダメージ ${e.mult}倍！`, sub: title ? `ダメージ量が${e.mult}倍になる！` : '' }], se: 'se-cutin' });
        break;
      }
      case 'judge': {
        const [me, them] = mySide === 'B' ? [e.b, e.a] : [e.a, e.b];
        const sub = e.by === 'down' ? `倒した数 ${me} 対 ${them}` : e.by === 'hp' ? `残りの体力 ${me} 対 ${them}` : '引き分け';
        push(e, BEAT_MS.banner, { fx: [{ type: 'banner', text: '判定！', sub }], se: 'se-cutin' });
        break;
      }
      case 'exposed':   // レイド: 子分を2匹倒すとボスが無防備(2026-12-25)
        push(e, BEAT_MS.banner, { patch: [set(e.unit, { exposed: true })], fx: [{ type: 'banner', text: 'ボスの守りが崩れた!', sub: '受けるダメージ1.5倍' }], se: 'se-cutin' });
        break;
      case 'timeUp':   // 強敵戦の時間切れ(2026-12-16)
        push(e, BEAT_MS.banner, { fx: [{ type: 'banner', text: '時間切れ！', sub: '' }], se: 'se-cutin' });
        break;
      case 'miss': case 'cover': case 'stance':
        push(e, BEAT_MS.info, {});
        break;
      default: break;
    }
  }
  return beats;
}

// まとめられる種類と、まとめたコマの後ろに回してよい種類
const GROUPABLE = new Set(['damage', 'heal', 'cure', 'soften', 'mod', 'status', 'mark', 'spot']);
const DEFERRABLE = new Set(['faint', 'gauge', 'trait', 'retarget']);
// 強化・弱体は、同じ向きなら能力が違ってもまとめる(祝い済みな音の4つの強化を1コマに。2026-12-26 スピード感)。同じ人の同じ能力は2つ目から別のコマ
const targetOf = e => (e.type === 'damage' ? e.target : e.type === 'mod' ? `${e.unit}:${e.stat}` : e.unit);
const sameKind = (a, b) => a.type === b.type && (a.type !== 'mod' || (a.mult > 1) === (b.mult > 1))
  && (a.type !== 'status' || a.status === b.status) && (a.type !== 'damage' || a.actor === b.actor);
// イベント列 → [イベント | { group: [イベント…] }]。同じ種類の効果が別々の対象に続いたらまとめる
function groupEvents(events) {
  const out = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (!GROUPABLE.has(e.type)) { out.push(e); continue; }
    const g = [e], deferred = [], seen = new Set([targetOf(e)]);
    let j = i + 1, last = i;
    for (; j < events.length; j++) {
      const x = events[j];
      if (DEFERRABLE.has(x.type)) { deferred.push(x); continue; }
      if (sameKind(e, x) && !seen.has(targetOf(x))) { g.push(x); seen.add(targetOf(x)); last = j; continue; }
      break;
    }
    if (g.length === 1) { out.push(e); continue; }
    out.push({ group: g });
    // まとめた範囲の中で後ろに回したもの(範囲より後ろのものは、そのまま順に処理する)
    const inRange = deferred.filter(x => events.indexOf(x, i) <= last);
    out.push(...inRange);
    i = last;
  }
  return out;
}
