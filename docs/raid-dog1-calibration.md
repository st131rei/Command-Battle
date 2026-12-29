# dog1 調整結果 2026-12-29

再現コマンドは `node scripts/raid-dog-top.mjs`。両側とも CPU の smart は 1。

## Lv1・弱点なしの上位5組

限定込みの非表示でない24人から friend が重複しない1,556組を各6戦、上位100組を各60戦、上位15組を各600戦。Lv50・覚醒5・深層解放なし。最終600戦の平均で1位をTOPとした。

|順位|キャラID|平均ダメージ|
|---:|---|---:|
|1|nakata-ssr / kinpara-ssr-bd / sugai-ssr-w1|7,500.0|
|2|nakata-ssr / yamaguchi-ssr / matsumura-ssr-dog|7,482.0|
|3|nakata-ssr / yamaguchi-ssr / kinpara-ssr-bd|7,034.7|
|4|nakata-ssr / yamaguchi-sr / matsumura-ssr-dog|6,891.4|
|5|nakata-ssr / kinpara-sr / sugai-ssr-w1|6,826.7|

## 設定と通し計測

初期HP 344,000、grow 1.10。LvごとにLv1基準で攻撃+4%、防御+3%、素早さ・集中+2%、受けるダメージと反応のしきい値+16%。TOPのLv10・弱点なし500戦の最大21,847から maxPerWrite を44,000に設定。

合計0から残りHPを引き継ぎ、撃破時は残りHPと実ダメージの大きい方を加算。Lv10撃破まで各条件10周。弱点なしは平均 **452.9回**、450〜457回。各周は451、453、457、457、450、451、453、453、453、451回。

弱点を固定した平均は会心376.3回、継続ダメージ439.4回、必殺技395.3回、単体攻撃334.5回、全体攻撃419.7回。

## 満タンからの1戦

弱点なしで各500戦。探索とは別の乱数を使用。中くらいはまつむらを除く恒常から毎回抽選し、Lv30・覚醒1。

|Lv|編成|平均ダメージ|HP比|全滅率|
|---:|---|---:|---:|---:|
|1|TOP|7,481.3|2.175%|0%|
|5|TOP|11,808.5|2.345%|0%|
|10|TOP|16,835.9|2.076%|0%|
|1|中くらい|898.7|0.261%|16.6%|
|5|中くらい|1,190.5|0.236%|28.4%|
|10|中くらい|1,348.7|0.166%|40.2%|

TOPのLv10の削り率はLv1の約95%。上位2組の差は約0.24%で、試行や並び順によって逆転しうる。中くらいはLv10で約4割が全滅する。

## 変更ファイル

- 設定・戦闘・送信上限　`src/data/events.js`、`src/game/raid.js`、`src/battle/state.js`、`firestore.rules`
- 表示　`src/ui/event-screen.js`、`src/ui/rulebook.js`
- 計測　`scripts/raid-dog-top.mjs`、`scripts/raid-dog-calibrate.mjs`、本ファイル
- テスト　`tests/raid-battle.test.js`、`tests/raid.test.js`。npm test は898件成功。goldenの変更なし。
