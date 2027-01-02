// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2027-01-02 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -257,
  "nakata-ssr": 256,
  "ogata-sr": -174,
  "ogata-ssr": 164,
  "yamaguchi-sr": -289,
  "yamaguchi-ssr": 38,
  "usukura-sr": -285,
  "usukura-ssr": 201,
  "kinpara-sr": -289,
  "kinpara-ssr": 84,
  "naoto-sr": -86,
  "naoto-ssr": 327,
  "sugai-sr": -309,
  "sugai-ssr": -59,
  "kazuma-sr": -141,
  "kazuma-ssr": 87,
  "matsumura-sr": -244,
  "matsumura-ssr": 147,
  "yamaguchi-ssr-bb": 133,
  "kinpara-ssr-bd": 229,
  "matsumura-ssr-dog": 414,
  "ogata-ssr-post": 159,
  "naoto-ssr-bd": 41,
  "kazuma-ssr-bd": 0,
  "sugai-ssr-w1": 105,
  "kinpara-sr-w1": -253
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.297,
  "mp": 0.174,
  "atk": 1.229,
  "def": 0.715,
  "spd": 0.233,
  "foc": 0.587
};
