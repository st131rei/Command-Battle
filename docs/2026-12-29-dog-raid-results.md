# dog1 見直し結果 2026-12-29

## 調整

- 7ターン制。3・6ターン目にため、4・7ターン目に全体攻撃。撃った直後から次の2ターンが終わるまで防御×0.7。
- ボス攻撃440、ぶちかまし150、ごろごろ転がり90。ポメは味方全体の攻撃×1.2。大技の威力180では中くらい・まつむらなしの全滅が500回で8%だったため、220に上げた。
- Lv1 HPは8,000。中くらい・まつむらなしの平均391が4.9%。全条件の最大5,308の約2倍に合わせ、送信上限とFirestoreの上限を11,000にした。

## 自動対戦

`node scripts/raid-dog-calibrate.mjs 1000`。乱数シード2027、Lv1満タンから開始。両陣営ともCPUで、恒常から無作為に編成。まつむらありでは1枠を固定。無防備は子分を2匹倒した割合。割合は丸めて表示。

各条件 1000 回・最大 7 ターン

| 育成 | まつむら | 平均ダメージ | Lv1 HP比 | 最大 | 無防備 | 全滅 | 平均ターン |
|---|---|---:|---:|---:|---:|---:|---:|
| 弱め(Lv15・覚醒0) | なし | 197 | 2.5% | 967 | 0% | 43% | 6.5 |
| 弱め(Lv15・覚醒0) | あり | 246 | 3.1% | 924 | 3% | 8% | 7.0 |
| 中くらい(Lv30・覚醒1) | なし | 391 | 4.9% | 1877 | 14% | 13% | 7.0 |
| 中くらい(Lv30・覚醒1) | あり | 530 | 6.6% | 2211 | 33% | 0% | 7.0 |
| 強い(Lv50・覚醒3) | なし | 886 | 11.1% | 4184 | 62% | 0% | 7.0 |
| 強い(Lv50・覚醒3) | あり | 1296 | 16.2% | 5308 | 77% | 0% | 7.0 |

## 確認と注意点

- `npm.cmd test` 890件すべて成功。ブラウザ実機とFirestore実環境での動作は未確認。
- devと本番にそれぞれ新しい firestore.rules の反映が必要。本番公開時は開催時刻も合わせる。順位確定には従来どおり final が必要。
- 過去の累計から1回の最高は復元できないため、旧記録は新たにダメージを送るまで最高ランキングの対象外。11,000を超える挑戦は最高の送信値のみ11,000に制限し、累計は分割送信。
- 全滅率はCPU編成での目安。手動操作や特定編成での最大値は未検証。

## 変更ファイル

- firestore.rules
- scripts/raid-dog-calibrate.mjs
- src/battle/turn.js
- src/data/characters.js
- src/data/events.js
- src/game/event.js
- src/game/raid-sync.js
- src/game/raid.js
- src/net/firebase.js
- src/ui/battle-detail.js
- src/ui/event-screen.js
- src/ui/log.js
- src/ui/match.js
- src/ui/raid-net.js
- src/ui/rulebook.js
- src/ui/timeline.js
- tests/event.test.js
- tests/golden/stats.json
- tests/golden/texts.json
- tests/raid-battle.test.js
- tests/raid-sync.test.js
- tests/raid.test.js
- docs/2026-12-29-dog-raid-results.md
