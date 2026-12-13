// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-13 / 試合数: 24000 + 8000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -188,
  "nakata-ssr": 305,
  "ogata-sr": -155,
  "ogata-ssr": 77,
  "yamaguchi-sr": -200,
  "yamaguchi-ssr": 181,
  "usukura-sr": -187,
  "usukura-ssr": 215,
  "kinpara-sr": -207,
  "kinpara-ssr": 174,
  "naoto-sr": -131,
  "naoto-ssr": 217,
  "sugai-sr": -215,
  "sugai-ssr": 53,
  "kazuma-sr": -58,
  "kazuma-ssr": 138,
  "matsumura-sr": -171,
  "matsumura-ssr": 151
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.348,
  "mp": 0,
  "atk": 1.467,
  "def": 0.551,
  "spd": 0.094,
  "foc": 0.69
};
