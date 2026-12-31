// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-31 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -242,
  "nakata-ssr": 279,
  "ogata-sr": -188,
  "ogata-ssr": 201,
  "yamaguchi-sr": -305,
  "yamaguchi-ssr": 46,
  "usukura-sr": -349,
  "usukura-ssr": 115,
  "kinpara-sr": -281,
  "kinpara-ssr": 111,
  "naoto-sr": -147,
  "naoto-ssr": 234,
  "sugai-sr": -295,
  "sugai-ssr": -30,
  "kazuma-sr": -120,
  "kazuma-ssr": 139,
  "matsumura-sr": -252,
  "matsumura-ssr": 213,
  "yamaguchi-ssr-bb": 171,
  "kinpara-ssr-bd": 189,
  "matsumura-ssr-dog": 495,
  "ogata-ssr-post": 179,
  "naoto-ssr-bd": -7,
  "sugai-ssr-w1": 132,
  "kinpara-sr-w1": -287
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.312,
  "mp": 0.131,
  "atk": 1.359,
  "def": 0.507,
  "spd": 0.22,
  "foc": 0.603
};
