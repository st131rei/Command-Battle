// 戦闘力の目盛り(scripts/power-calibrate.mjs が自動対戦から測って書き出す。手で直さない)
// 測った日: 2026-12-14 / 試合数: 24000 + 8000×6
export const POWER_BASE = 1000;
// キャラの強さ(Lv1・振りなし。18体の平均が 0)
export const CHAR_RATING = {
  "kinpara-ssr-bd": 260, // 自動対戦(2026-12-26、12000試合)で同条件のおがた〈郵便屋さん〉189 に対し 198。表のおがた 252 に合わせた値
  "nakata-sr": -193,
  "nakata-ssr": 313,
  "ogata-sr": -133,
  "ogata-ssr": 83,
  "ogata-ssr-post": 252,
  "yamaguchi-sr": -196,
  "yamaguchi-ssr": 183,
  "usukura-sr": -170,
  "usukura-ssr": 217,
  "kinpara-sr": -210,
  "kinpara-ssr": 139,
  "naoto-sr": -110,
  "naoto-ssr": 204,
  "sugai-sr": -223,
  "sugai-ssr": 61,
  "kazuma-sr": -50,
  "kazuma-ssr": 137,
  "matsumura-sr": -177,
  "matsumura-ssr": 123,
  // 限定キャラ(2026-12-16): 自動対戦の勝率(55.4%・34.3%)から近いキャラに合わせた仮の値。power-calibrate.mjs を回したら置き換わる
  "sugai-ssr-w1": 177,
  "kinpara-sr-w1": -185,
  "naoto-ssr-bd": -29,
  "matsumura-ssr-dog": 180, // 自動対戦(2026-12-24、各2万試合)で同条件のおがた〈郵便屋さん〉201・すがい〈冬の選手権〉167 に対し 131。表のおがた 252 に合わせて足した仮の値 // 自動対戦(2026-12-20、ゲージ150・ケーキ10%)で測った値
};
// ステータス1あたりの値
export const STAT_VALUE = {
  "hp": 0.355,
  "mp": 0.123,
  "atk": 1.597,
  "def": 0.542,
  "spd": 0.129,
  "foc": 0.69
};
