// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-13 / 試合数: 24000 + 8000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -179,
  "nakata-ssr": 200,
  "ogata-sr": -158,
  "ogata-ssr": 70,
  "yamaguchi-sr": -195,
  "yamaguchi-ssr": 199,
  "usukura-sr": -187,
  "usukura-ssr": 220,
  "kinpara-sr": -207,
  "kinpara-ssr": 152,
  "naoto-sr": -122,
  "naoto-ssr": 211,
  "sugai-sr": -228,
  "sugai-ssr": 22,
  "kazuma-sr": -26,
  "kazuma-ssr": 237,
  "matsumura-sr": -192,
  "matsumura-ssr": 183
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.318,
  "mp": 0.057,
  "atk": 1.54,
  "def": 0.542,
  "spd": 0.066,
  "foc": 0.739
};
