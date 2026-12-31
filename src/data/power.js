// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-31 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -242,
  "nakata-ssr": 290,
  "ogata-sr": -197,
  "ogata-ssr": 188,
  "yamaguchi-sr": -291,
  "yamaguchi-ssr": 29,
  "usukura-sr": -329,
  "usukura-ssr": 117,
  "kinpara-sr": -274,
  "kinpara-ssr": 102,
  "naoto-sr": -151,
  "naoto-ssr": 234,
  "sugai-sr": -294,
  "sugai-ssr": -42,
  "kazuma-sr": -114,
  "kazuma-ssr": 143,
  "matsumura-sr": -266,
  "matsumura-ssr": 224,
  "yamaguchi-ssr-bb": 203,
  "kinpara-ssr-bd": 190,
  "matsumura-ssr-dog": 472,
  "ogata-ssr-post": 194,
  "naoto-ssr-bd": -11,
  "sugai-ssr-w1": 119,
  "kinpara-sr-w1": -294
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.298,
  "mp": 0.115,
  "atk": 1.341,
  "def": 0.56,
  "spd": 0.25,
  "foc": 0.525
};
