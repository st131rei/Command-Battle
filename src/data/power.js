// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-31 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -245,
  "nakata-ssr": 273,
  "ogata-sr": -213,
  "ogata-ssr": 184,
  "yamaguchi-sr": -277,
  "yamaguchi-ssr": 41,
  "usukura-sr": -336,
  "usukura-ssr": 120,
  "kinpara-sr": -290,
  "kinpara-ssr": 111,
  "naoto-sr": -146,
  "naoto-ssr": 260,
  "sugai-sr": -291,
  "sugai-ssr": -38,
  "kazuma-sr": -129,
  "kazuma-ssr": 114,
  "matsumura-sr": -267,
  "matsumura-ssr": 224,
  "yamaguchi-ssr-bb": 165,
  "kinpara-ssr-bd": 199,
  "matsumura-ssr-dog": 516,
  "ogata-ssr-post": 176,
  "naoto-ssr-bd": 7,
  "sugai-ssr-w1": 112,
  "kinpara-sr-w1": -272
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.301,
  "mp": 0.077,
  "atk": 1.41,
  "def": 0.602,
  "spd": 0.23,
  "foc": 0.575
};
