// 値の形を確かめる小さな道具(セーブ・通信・データの読み込みで使う)。2026-12-25 6か所にあった同じものをまとめた
export const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
export const isNum = x => typeof x === 'number' && Number.isFinite(x);
// 0以上の整数(安全な範囲)。それ以外は d(セーブの数を整えるときに使う。2026-12-27 3か所にあった同じものをまとめた)
export const nat = (x, d = 0) => (Number.isSafeInteger(x) && x >= 0 ? x : d);
