// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-31 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -250,
  "nakata-ssr": 302,
  "ogata-sr": -212,
  "ogata-ssr": 233,
  "yamaguchi-sr": -284,
  "yamaguchi-ssr": 41,
  "usukura-sr": -331,
  "usukura-ssr": 131,
  "kinpara-sr": -283,
  "kinpara-ssr": 126,
  "naoto-sr": -156,
  "naoto-ssr": 244,
  "sugai-sr": -290,
  "sugai-ssr": -32,
  "kazuma-sr": -129,
  "kazuma-ssr": 140,
  "matsumura-sr": -289,
  "matsumura-ssr": 222,
  "yamaguchi-ssr-bb": 13,
  "kinpara-ssr-bd": 227,
  "matsumura-ssr-dog": 531,
  "ogata-ssr-post": 211,
  "naoto-ssr-bd": -13,
  "sugai-ssr-w1": 132,
  "kinpara-sr-w1": -284
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.299,
  "mp": 0.157,
  "atk": 1.399,
  "def": 0.551,
  "spd": 0.18,
  "foc": 0.558
};
