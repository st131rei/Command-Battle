// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-13 / 試合数: 24000 + 8000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -180,
  "nakata-ssr": 322,
  "ogata-sr": -149,
  "ogata-ssr": 78,
  "yamaguchi-sr": -195,
  "yamaguchi-ssr": 178,
  "usukura-sr": -178,
  "usukura-ssr": 216,
  "kinpara-sr": -224,
  "kinpara-ssr": 164,
  "naoto-sr": -123,
  "naoto-ssr": 211,
  "sugai-sr": -234,
  "sugai-ssr": 23,
  "kazuma-sr": -22,
  "kazuma-ssr": 193,
  "matsumura-sr": -200,
  "matsumura-ssr": 120
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.322,
  "mp": 0.063,
  "atk": 1.528,
  "def": 0.563,
  "spd": 0.085,
  "foc": 0.676
};
