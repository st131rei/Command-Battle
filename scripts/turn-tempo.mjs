import { pathToFileURL } from 'node:url';
import { playBattle } from '../tests/golden/compute.js';
import { buildTimeline, VOICE_WAIT_MAX_MS } from '../src/ui/timeline.js';

const medianMs = { attack: 1380, damage: 1750, faint: 2530, heal: 1750, select: 1590, special: 3540, victory: 2490 };
function duration(beats) {
  return beats.reduce((sum, b) => {
    const voice = b.waitVoice ? medianMs[b.voice.cue.replace(/[12]$/, '')] : 0;
    return sum + Math.max(b.ms, Math.min(voice, VOICE_WAIT_MAX_MS));
  }, 0);
}

const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
export function measure(seeds = 300) {
  const samples = { 1: {}, 2: {} };
  for (let seed = 1; seed <= seeds; seed++) playBattle(seed, (events, state, side) => {
    for (const speed of [1, 2]) {
      const add = (kind, ms) => (samples[speed][kind] ??= []).push(ms);
      const beats = buildTimeline(events, state, side, speed);
      add('turn', duration(beats));
      // Use the same action boundaries as tap-to-skip. Categories can overlap.
      let action = [];
      function record() {
        const ms = duration(action);
        if (action[0]?.line?.text.endsWith('の反撃!')) return add('counter', ms);
        const fx = action.flatMap(b => b.fx);
        const cut = fx.find(f => f.type === 'cutin');
        const hits = fx.filter(f => ['damage', 'crit'].includes(f.kind));
        const targets = new Set(hits.map(f => f.unit));
        if (cut) add(cut.variant, ms);
        if (hits.some(f => f.kind === 'crit')) add('crit', ms);
        if (targets.size < hits.length) add('multi', ms);
        if (targets.size > 1) add('all', ms);
        if (fx.some(f => f.kind === 'heal')) add('heal', ms);
        if (fx.some(f => f.type === 'aura')) add('buff', ms);
        const cover = action.some(b => b.line?.text.endsWith('かばった'));
        if (cover) add('cover', ms);
        if (!cover && !cut && hits.length === 1 && hits[0].kind === 'damage' && fx.some(f => f.type === 'lunge')) add('normal', ms);
      }
      for (const b of beats) {
        if (b.voice?.cue === 'faint') add('faint', duration([b]));
        if (b.head || b.line?.text.endsWith('の反撃!')) {
          record();
          action = [];
        }
        action.push(b);
      }
      record();
    }
  });
  for (const data of Object.values(samples)) {
    const turns = data.turn.sort((a, b) => a - b);
    for (const key of Object.keys(data)) data[key] = mean(data[key]);
    data.median = mean([turns[Math.floor((turns.length - 1) / 2)], turns[Math.floor(turns.length / 2)]]);
    data.count = turns.length;
  }
  return samples;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.table(measure());
