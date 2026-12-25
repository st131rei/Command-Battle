# 設計の決定記録(ADR)

あとから「なぜこうなっているのか」を読めるように、作り方の大きな決まりを1つずつ残す。
仕様(キャラの数値・技)の決定は `docs/superpowers/specs/`、作業の計画は `docs/superpowers/plans/` に置く。

| 番号 | 題 | 状態 |
|---|---|---|
| [0001](0001-layer-dependencies.md) | 層の依存の向き(data ← battle ← game ← net ← ui) | 採用 |
| [0002](0002-no-build-static-site.md) | ビルドなしの静的サイトと「版の印」 | 採用 |
| [0003](0003-online-battle-host-authority.md) | オンライン対戦は「ホストが計算する」P2P | 採用 |
| [0004](0004-firebase-cloud-save.md) | サーバーは Firebase、セーブはクラウドが正本 | 採用 |
| [0005](0005-safety-net-golden-and-ui-check.md) | 安全網: ゴールデンテストと画面の撮り比べ | 採用 |
| [0006](0006-dev-preview-and-main-release.md) | dev で確かめてから main を本番に出す | 採用 |
| [0007](0007-screen-definitions-and-nav.md) | 画面は1画面1ファイルの定義と、履歴で戻る | 採用 |
| [0008](0008-save-gateway.md) | セーブの変更は窓口を通し、結果を返す | 採用 |

0002〜0008 は、2026-12-25 にそれまでの設計資料(`docs/superpowers/specs/`・`docs/refactoring/`)とコードから書き起こした。「検討した他の案」のうち資料に無いものは、Claude が今の作りから読み取った理由で、当時ユーザーと話し合ったものではない。

## 書き方
- ファイル名は `NNNN-英語の短い名前.md`。番号は増やすだけで、使い回さない
- 見出しは「背景 / 決定内容 / 検討した他の案 / 結果・トレードオフ」
- 決定を変えるときは、古い ADR のステータスを「置き換え(→ NNNN)」にして、新しい ADR を足す(古いものは消さない)
