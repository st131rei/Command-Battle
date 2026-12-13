import { CHARACTERS, FRIENDSHIPS } from '../data/characters.js';
import { powerOf } from './power.js';

// 裏モード(CPU戦のハードモード): 編成に「縛り」を付けて戦う。CPU は必ず賢く、強い組み合わせで来る。勝てば石 ×1.5
// CPU Lv7 以上に一度勝つと出てくる(save.hardUnlocked)
export const HARD_UNLOCK_LEVEL = 7;
export const HARD_STONE_MULT = 1.5;

const healer = id => CHARACTERS[id].skills.some(sk => sk.kind === 'heal');
const pairs = ids => FRIENDSHIPS.filter(fr => fr.pair.every(f => ids.some(id => CHARACTERS[id].friend === f)));

// check(save, ids) → 合っていなければ理由の文、合っていれば ''
export const HARD_RULES = [
  { id: 'sr-only', name: 'SR だけ', text: '3人とも SR で戦う',
    check: (save, ids) => (ids.every(id => CHARACTERS[id].rank === 'SR') ? '' : 'SSR が入っています') },
  { id: 'one-ssr', name: 'SSR は1人まで', text: 'SSR は1人までしか入れられない',
    check: (save, ids) => (ids.filter(id => CHARACTERS[id].rank === 'SSR').length <= 1 ? '' : 'SSR が2人以上います') },
  { id: 'no-heal', name: '回復なし', text: '回復の技を持つキャラを入れられない',
    check: (save, ids) => { const h = ids.filter(healer); return h.length ? `${h.map(id => CHARACTERS[id].name).join('・')}は回復の技を持っています` : ''; } },
  { id: 'no-pair', name: '友情技なし', text: '友情技の組になる2人を一緒に入れられない',
    check: (save, ids) => { const p = pairs(ids); return p.length ? `友情技の組(${p[0].skill.name})が入っています` : ''; } },
  { id: 'low-power', name: '戦闘力 3000 以下', text: 'チームの戦闘力の合計が 3000 以下',
    check: (save, ids) => { const t = ids.reduce((a, id) => a + powerOf(id, save.roster[id]), 0); return t <= 3000 ? '' : `チームの戦闘力が ${t} です`; } },
];
export const hardRule = id => HARD_RULES.find(r => r.id === id) || HARD_RULES[0];
