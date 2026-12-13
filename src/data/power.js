// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-13 / 試合数: 24000 + 8000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "nakata-sr": -179,
  "nakata-ssr": 201,
  "ogata-sr": -158,
  "ogata-ssr": 70,
  "yamaguchi-sr": -196,
  "yamaguchi-ssr": 198,
  "usukura-sr": -187,
  "usukura-ssr": 220,
  "kinpara-sr": -208,
  "kinpara-ssr": 152,
  "naoto-sr": -123,
  "naoto-ssr": 212,
  "sugai-sr": -226,
  "sugai-ssr": 22,
  "kazuma-sr": -28,
  "kazuma-ssr": 237,
  "matsumura-sr": -191,
  "matsumura-ssr": 184
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.316,
  "mp": 0.053,
  "atk": 1.547,
  "def": 0.549,
  "spd": 0.072,
  "foc": 0.728
};
