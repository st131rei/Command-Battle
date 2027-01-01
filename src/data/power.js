// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2027-01-01 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -253,
  "nakata-ssr": 282,
  "ogata-sr": -211,
  "ogata-ssr": 195,
  "yamaguchi-sr": -291,
  "yamaguchi-ssr": 57,
  "usukura-sr": -325,
  "usukura-ssr": 108,
  "kinpara-sr": -277,
  "kinpara-ssr": 78,
  "naoto-sr": -175,
  "naoto-ssr": 204,
  "sugai-sr": -304,
  "sugai-ssr": -23,
  "kazuma-sr": -140,
  "kazuma-ssr": 108,
  "matsumura-sr": -239,
  "matsumura-ssr": 337,
  "yamaguchi-ssr-bb": 161,
  "kinpara-ssr-bd": 251,
  "matsumura-ssr-dog": 443,
  "ogata-ssr-post": 162,
  "naoto-ssr-bd": -8,
  "sugai-ssr-w1": 118,
  "kinpara-sr-w1": -258
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.29,
  "mp": 0.091,
  "atk": 1.257,
  "def": 0.691,
  "spd": 0.184,
  "foc": 0.626
};
