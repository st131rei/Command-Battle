# Command-Battle(ウルスタ / Ursula Stars)

身内で遊ぶ、3対3のコマンドバトル。スマホの横画面向けのブラウザゲーム(ホーム画面に置けるアプリ)。
ビルドなしの静的サイトで、`index.html` が `src/` の ES モジュールをそのまま読む(ADR 0002)。

## 動かす
```sh
python -m http.server 8000      # 何でもよいので静的サーバーで開く
# http://localhost:8000/ (localhost は開発用の Firebase につながる)
```

## 確かめる
```sh
npm test                                   # node --test tests/*.test.js(依存なし。20秒ほど)
python scripts/ui-check.py run <名前>      # 全画面を3寸法で撮る。はみ出しも調べる(Edge と playwright が要る)
python scripts/ui-check.py compare <前> <後>
```
- 整理(リファクタリング)のときは、変更前と後を撮り比べ、差が 0 か意図したものだけかを見る(ADR 0005)
- `tests/golden/` は「今の出力」の記録。挙動を変えると決めたときだけ `node scripts/golden-update.mjs` で作り直す(戦闘の結果は `--logic` を付けたときだけ)

## 変更を出すとき
1. 版の印を上げる: `index.html` の `src/main.js?v=…` を新しい印(`YYYYMMDD` + 英字1文字)に変える
2. `python scripts/make-importmap.py` を回す(importmap・`precache.json`・`sw.js` の印を作り直す。js や先に置く画像を増減したときも)
3. プレイヤーに見える変更なら、`src/game/news.js` の `NEWS` の**一番上**にお知らせを足す
4. `npm test` が通ってから `dev` に push する(Preview の URL で実機確認)。本番(`main`)に出すかはユーザーが決める(ADR 0006)

## 作りの地図
| 場所 | 中身 |
|---|---|
| `src/data/` | キャラ・数値・イベント・ガチャの定義 |
| `src/battle/` | 戦闘エンジン(純粋な関数。乱数は引数で受ける) |
| `src/game/` | セーブ・育成・ガチャ・CPU戦などの決まりごと(DOM・通信なし) |
| `src/net/` | Firebase とオンライン対戦(PeerJS) |
| `src/ui/` | 画面。`ui/screens/<id>.js` が1画面の定義、`ui/nav.js` が画面の履歴、`ui/fx/` が戦闘の演出 |
| `src/main.js` | 起動と画面のつなぎ |
| `css/` | `base.css`(変数・土台)→ `parts.css`(共通の部品)→ `screens.css`(画面ごとの節)→ `tournament.css`(大会の画面) |
| `worker.js` | Cloudflare Workers(静的ファイルの配信と、不具合・要望の受け口) |
| `scripts/` | 道具: 自動対戦で強さを測る(`balance-sim`・`meta-teams`・`cpu-calibrate`・`power-calibrate`・`raid-calibrate`)、キャラ一覧(`char-sheet`)、絵・音の加工 |
| `docs/adr/` | 設計の決定記録。依存の向きは ADR 0001(`tests/imports.test.js` が確かめる) |
| `docs/superpowers/` | 機能ごとの設計(`specs/`)と実装の計画(`plans/`) |
