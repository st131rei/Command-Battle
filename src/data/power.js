// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-31 / 試合数: 24000 + 8000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -243,
  "nakata-ssr": 306,
  "ogata-sr": -188,
  "ogata-ssr": 218,
  "yamaguchi-sr": -292,
  "yamaguchi-ssr": 41,
  "usukura-sr": -340,
  "usukura-ssr": 125,
  "kinpara-sr": -283,
  "kinpara-ssr": 111,
  "naoto-sr": -138,
  "naoto-ssr": 260,
  "sugai-sr": -282,
  "sugai-ssr": -11,
  "kazuma-sr": -112,
  "kazuma-ssr": 133,
  "matsumura-sr": -261,
  "matsumura-ssr": 240,
  "yamaguchi-ssr-bb": -144,
  "kinpara-ssr-bd": 223,
  "matsumura-ssr-dog": 525,
  "ogata-ssr-post": 228,
  "naoto-ssr-bd": 3,
  "sugai-ssr-w1": 140,
  "kinpara-sr-w1": -259
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.307,
  "mp": 0.133,
  "atk": 1.34,
  "def": 0.569,
  "spd": 0.147,
  "foc": 0.561
};
