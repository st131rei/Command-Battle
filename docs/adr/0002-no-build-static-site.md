# 0002 ビルドなしの静的サイトと「版の印」

- ステータス: 採用(2026-12-12 から。記録は 2026-12-25)
- 関連: `scripts/make-importmap.py`、`sw.js`、`index.html`、`wrangler.jsonc`、`.assetsignore`

## 背景
身内で遊ぶゲームを1人で作り、スマホのブラウザ(ホーム画面に置いたアプリを含む)で動かす。
公開先は静的なファイルをそのまま配れる所(はじめは GitHub Pages、2026-12-21 から Cloudflare Workers の静的アセット)。
ビルドの道具を入れると、道具の更新・設定・壊れたときの調べものが1人の負担になる。

## 決定内容
- ビルドしない。`src` の ES モジュールをブラウザがそのまま読む。npm の依存はゼロ(`package.json` はテストの起動だけ)
- 外のライブラリ(Firebase・PeerJS)は CDN から読む。PeerJS は integrity を付ける
- キャッシュ対策は「版の印」(`?v=YYYYMMDD` + 英字1文字)で行う
  - `index.html` の importmap が、すべての `src/**/*.js` を `?v=` 付きの URL に読み替える。CSS の `<link>` も同じ印にそろえる
  - Service Worker(`sw.js`)は、印ごとに別のキャッシュ(`cb-shell-<印>`)へ `precache.json` の一覧を先に入れ、古い印のキャッシュを消す
  - 印を上げたとき、または js・先に置く画像を増減したときは `python scripts/make-importmap.py` で importmap・precache.json・sw.js の印を作り直す(手で書かない)
- テストは Node の標準のテスト(`node --test`)だけで動かす。DOM の模造品(jsdom など)は入れない

## 検討した他の案
- **Vite などでまとめる**: 読み込みは速くなるが、道具が増え、Cloudflare 側にもビルドの設定が要る。今の規模(js 約130本)なら HTTP/2 と先読みで足りる
- **ファイル名にハッシュを付ける**: ビルドの道具が要る。印を1つ上げる方式なら Python の小さな台本で済む
- **キャッシュしない**: 電波の弱い所で開けなくなる。ホーム画面のアプリとして遊ぶので、オフラインでも起動したい

## 結果・トレードオフ
- 書いたものがそのまま動くので、直してから確かめるまでが速い
- 印の上げ忘れ・importmap の作り忘れで、古いモジュールと新しいモジュールが混ざる危険がある。`tests/importmap.test.js`・`tests/sw.test.js` が、importmap に全モジュールが載っていること・印がそろっていることを確かめる
- DOM を触る画面の中身は Node でテストできない。画面は `scripts/ui-check.py` の撮影と比べ合わせで確かめる(ADR 0005)。DOM を使わずに書ける計算は、画面のファイルから分けてテストする(例: `ui/picker.js`・`ui/timeline.js`・`ui/battle-detail.js`)
