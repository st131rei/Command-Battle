// 値の形を確かめる小さな道具(セーブ・通信・データの読み込みで使う)。2026-12-25 6か所にあった同じものをまとめた
export const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
export const isNum = x => typeof x === 'number' && Number.isFinite(x);
