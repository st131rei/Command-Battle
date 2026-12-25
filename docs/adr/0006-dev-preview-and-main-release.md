# 0006 dev で確かめてから main を本番に出す

- ステータス: 採用(2026-12-18。記録は 2026-12-25)
- 関連: `wrangler.jsonc`、`.assetsignore`、`src/game/news.js`

## 背景
遊んでいる人がいる状態で毎日更新する。壊れた版を出すと、全員のセーブや対戦に響く。
Cloudflare Workers は、main 以外のブランチを別の URL(Preview)で出せる。

## 決定内容
- ふだんの作業は `dev` ブランチ。push すると `https://dev-command-battle.<アカウント>.workers.dev` で開ける。ここで実機確認をする
- 本番に出すのは `main` に入れたときだけ。**本番に出すかはユーザーが決める**(Claude は聞いてから出す)
- 本番に出した後は、トップの URL を `curl -sL` で取り、新しい版の印が出ていることを確かめる
- プレイヤーに見える変更には、同じ push でお知らせ(`src/game/news.js`)を付ける
- ゲームに要らないもの(docs・tests・scripts・設定ファイル・*.md)は `.assetsignore` で配らない

## 検討した他の案
- **main だけで作業する**: 確かめる場所がなく、壊れた版がそのまま出る
- **本番の前に自動のテストを CI で回す**: 今は手元で `npm test` を回し、終了前の検証フック(`.devflow-verify.json`)で止めている。CI を足すなら GitHub Actions で `npm test` を回すのが最初の一歩

## 結果・トレードオフ
- Firebase は dev 用(`command-battle-dev`)と本番(`ursula-fight`)で別のプロジェクト。開いている URL で選ぶ(`net/firebase-config.js` の `pickConfig`)。dev で試したセーブは本番に混ざらないが、`firestore.rules` を変えたら両方に出す必要がある
- 本番にまだ出していない変更が dev にたまる。お知らせは dev のうちから書いておき、出すときに日付を見直す
