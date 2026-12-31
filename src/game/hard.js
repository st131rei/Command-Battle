import { CHARACTERS } from '../data/characters.js';
import { powerOf } from './power.js';

// 裏モード(CPU戦のハードモード): 編成に「縛り」を付けて戦う。CPU は必ず賢く、強い組み合わせで来る。勝てば星片 ×1.5
// CPU Lv7 以上に一度勝つと出てくる(save.hardUnlocked)
export const HARD_UNLOCK_LEVEL = 7;
export const HARD_STONE_MULT = 1.5;

const healer = id => CHARACTERS[id].skills.some(sk => sk.kind === 'heal' || sk.stealOne);
const guarder = id => CHARACTERS[id].skills.some(sk => sk.kind === 'guard');

// check(save, ids) → 合っていなければ理由の文、合っていれば ''
export const HARD_RULES = [
  { id: 'sr-only', name: 'SR だけ', text: '3人とも SR で戦う',
    check: (save, ids) => (ids.every(id => CHARACTERS[id].rank === 'SR') ? '' : 'SSR が入っています') },
  { id: 'one-ssr', name: 'SSR は1人まで', text: 'SSR は1人までしか入れられない',
    check: (save, ids) => (ids.filter(id => CHARACTERS[id].rank === 'SSR').length <= 1 ? '' : 'SSR が2人以上います') },
  { id: 'no-heal', name: '回復なし', text: '回復の技を持つキャラを入れられない',
    check: (save, ids) => { const h = ids.filter(healer); return h.length ? `${h.map(id => CHARACTERS[id].name).join('・')}は回復の技を持っています` : ''; } },
  { id: 'no-guard', name: 'かばうなし', text: 'かばうの技を持つキャラを入れられない',
    check: (save, ids) => { const g = ids.filter(guarder); return g.length ? `${g.map(id => CHARACTERS[id].name).join('・')}はかばうの技を持っています` : ''; } },
  { id: 'low-power', name: '戦闘力 3000 以下', text: 'チームの戦闘力の合計が 3000 以下',
    check: (save, ids) => { const t = ids.reduce((a, id) => a + powerOf(id, save.roster[id]), 0); return t <= 3000 ? '' : `チームの戦闘力が ${t} です`; } },
];
// 2026-12-15 に「友情技なし」(no-pair)を「かばうなし」(no-guard)に置き換えた。前の版で選んでいた人はそちらにする
const RENAMED = { 'no-pair': 'no-guard' };
export const hardRule = id => HARD_RULES.find(r => r.id === (RENAMED[id] || id)) || HARD_RULES[0];
