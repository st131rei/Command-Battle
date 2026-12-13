// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-13 / 試合数: 24000 + 8000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -170,
  "nakata-ssr": 192,
  "ogata-sr": -156,
  "ogata-ssr": 81,
  "yamaguchi-sr": -197,
  "yamaguchi-ssr": 182,
  "usukura-sr": -180,
  "usukura-ssr": 211,
  "kinpara-sr": -218,
  "kinpara-ssr": 137,
  "naoto-sr": -114,
  "naoto-ssr": 223,
  "sugai-sr": -256,
  "sugai-ssr": -2,
  "kazuma-sr": 3,
  "kazuma-ssr": 275,
  "matsumura-sr": -193,
  "matsumura-ssr": 183
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.327,
  "mp": 0.048,
  "atk": 1.544,
  "def": 0.571,
  "spd": 0.145,
  "foc": 0.745
};
