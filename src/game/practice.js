import { cpuLevel, cpuStoneMult, cpuUnderMult, hardBand } from './cpu.js';
import { HARD_UNLOCK_LEVEL, HARD_STONE_MULT } from './hard.js';

// CPU戦の決まりごと(DOM に触れない)。2026-12-16 main.js から出した

// CPU の強さ(Lv1〜10)の言葉
export const cpuWord = n => (n <= 2 ? 'やさしい' : n <= 4 ? 'ふつう' : n === 5 ? 'すこし強い' : n <= 7 ? '手ごわい' : n <= 9 ? 'かなり手ごわい' : '最強');

// CPU の設定。裏モードでは CPU は必ず賢く、強い組み合わせの上位から
export const practiceLevel = (level, isHard) => (isHard ? { ...cpuLevel(level), smart: 1, band: hardBand(cpuLevel(level).band) } : cpuLevel(level));

// 勝ったときの星片の倍率(裏モードはさらに HARD_STONE_MULT)
export const practiceStoneMult = (level, isHard, myPower) => cpuStoneMult(level) * cpuUnderMult(level, myPower) * (isHard ? HARD_STONE_MULT : 1);

// 自分(A)が CPU Lv7 以上に勝つと裏モードが出てくる(まだ出ていなければ)
export const unlocksHard = (save, winner, level) => winner === 'A' && level >= HARD_UNLOCK_LEVEL && !save.hardUnlocked;
