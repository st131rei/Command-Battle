// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2027-01-01 / 試合数: 12000 + 4000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -243,
  "nakata-ssr": 301,
  "ogata-sr": -183,
  "ogata-ssr": 194,
  "yamaguchi-sr": -295,
  "yamaguchi-ssr": 37,
  "usukura-sr": -341,
  "usukura-ssr": 97,
  "kinpara-sr": -272,
  "kinpara-ssr": 79,
  "naoto-sr": -157,
  "naoto-ssr": 196,
  "sugai-sr": -297,
  "sugai-ssr": -35,
  "kazuma-sr": -144,
  "kazuma-ssr": 85,
  "matsumura-sr": -251,
  "matsumura-ssr": 321,
  "yamaguchi-ssr-bb": 173,
  "kinpara-ssr-bd": 228,
  "matsumura-ssr-dog": 457,
  "ogata-ssr-post": 188,
  "naoto-ssr-bd": 8,
  "sugai-ssr-w1": 113,
  "kinpara-sr-w1": -257
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.297,
  "mp": 0.203,
  "atk": 1.268,
  "def": 0.693,
  "spd": 0.204,
  "foc": 0.469
};
