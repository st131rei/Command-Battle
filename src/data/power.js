// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2027-01-01 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -244,
  "nakata-ssr": 289,
  "ogata-sr": -200,
  "ogata-ssr": 196,
  "yamaguchi-sr": -299,
  "yamaguchi-ssr": 58,
  "usukura-sr": -340,
  "usukura-ssr": 113,
  "kinpara-sr": -275,
  "kinpara-ssr": 91,
  "naoto-sr": -168,
  "naoto-ssr": 214,
  "sugai-sr": -318,
  "sugai-ssr": -14,
  "kazuma-sr": -155,
  "kazuma-ssr": 107,
  "matsumura-sr": -230,
  "matsumura-ssr": 193,
  "yamaguchi-ssr-bb": 184,
  "kinpara-ssr-bd": 236,
  "matsumura-ssr-dog": 494,
  "ogata-ssr-post": 198,
  "naoto-ssr-bd": -39,
  "kazuma-ssr-bd": 56,
  "sugai-ssr-w1": 117,
  "kinpara-sr-w1": -265
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.305,
  "mp": 0.122,
  "atk": 1.249,
  "def": 0.727,
  "spd": 0.32,
  "foc": 0.521
};
