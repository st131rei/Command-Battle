// 値の形を確かめる小さな道具(セーブ・通信・データの読み込みで使う)。2026-12-25 6か所にあった同じものをまとめた
export const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
export const isNum = x => typeof x === 'number' && Number.isFinite(x);
// 0以上の整数(安全な範囲)。それ以外は d(セーブの数を整えるときに使う。2026-12-27 3か所にあった同じものをまとめた)
export const nat = (x, d = 0) => (Number.isSafeInteger(x) && x >= 0 ? x : d);
// 持ち物・イベントの数: 0以上の小数は切り捨てる(壊れた小数で全部 0 にならないように。2026-12-27)。NaN・負・数でないものは d
export const natFloor = (x, d = 0) => (isNum(x) && x >= 0 ? Math.min(Number.MAX_SAFE_INTEGER, Math.floor(x)) : d);
