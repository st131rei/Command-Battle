# dog1 再計測 2026-12-30

ため、ギガのしかかり、息切れ、ひるみ、気絶、キレと関連する表示・ログ・テストを削除。4技は維持。子分2匹撃破で無防備×1.5。弱点は挑戦開始時のLvで固定し×1.5。画面からLv倍率を削除。

攻撃400、初期HP 410,000。grow 1.1、statStep、takeStepは維持。Lv10のTOP最大25,711に対して送信上限は52,000。Firestoreルールも同値。

## Lv1 会心の上位3組

Lv50・覚醒5・深層なし。1,556組を6戦ずつ、上位100組を60戦ずつ、15組を600戦ずつ比較。表は最終段階の平均。

|編成|平均ダメージ|
|---|---:|
|nakata-ssr / kinpara-ssr-bd / sugai-ssr-w1|9,515|
|nakata-ssr / yamaguchi-ssr / kinpara-ssr-bd|8,791|
|nakata-ssr / yamaguchi-ssr / matsumura-ssr-dog|8,343|

## 各Lvの弱点あり

|TOPでLv1〜10を討伐|平均|最少|最多|
|---|---:|---:|---:|
|30試行|448.2回|444回|454回|

各500戦。中くらいは恒常からまつむらを除きランダム、Lv30・覚醒1。

|Lv|弱点|TOP平均|全滅|中くらい平均|全滅|
|---|---|---:|---:|---:|---:|
|1|会心|9,608|0%|852|19%|
|5|全体攻撃|13,516|0%|1,229|25.4%|
|10|全体攻撃|18,433|0%|1,469|39.6%|

## 確認

npm test 全894件成功。通信を模擬したLv5の画面。

- ui-check/dog1/battle-667x375.png
- ui-check/dog1/battle-844x390.png
- ui-check/dog1/event-667x375.png
- ui-check/dog1/event-844x390.png

## 変更ファイル

- css/screens.css
- firestore.rules
- scripts/raid-dog-calibrate.mjs
- scripts/raid-dog-top.mjs
- src/battle/damage.js
- src/battle/effects.js
- src/battle/state.js
- src/battle/turn.js
- src/data/balance.js
- src/data/characters.js
- src/data/events.js
- src/game/raid.js
- src/ui/battle-detail.js
- src/ui/event-screen.js
- src/ui/log.js
- src/ui/match.js
- src/ui/rulebook.js
- src/ui/timeline.js
- tests/battle-detail.test.js
- tests/golden/stats.json
- tests/raid-battle.test.js
- tests/raid.test.js
