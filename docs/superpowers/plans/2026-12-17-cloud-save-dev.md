# セーブのクラウド化: dev ブランチでの確認と公開の手順

2026-12-17。設計は `docs/superpowers/specs/2026-12-16-cloud-save-design.md`(「実装で設計と変えた所」「開発用と本番」の節を含む)。

## 作業ブランチ
- `dev` = 今の main(Firestore ルールのまとめ・深層解放のオンライン除外を含む)+ cloud-save の実装 5 コミット + 開発用/本番の切り替え。
- `main` へのマージ・push はしない(中田さんが確かめてからマージする)。

## できていること
1. 開発用と本番の切り替え(`src/net/firebase-config.js` の `pickConfig`。テスト付き)。DEV の値は仮。
2. `firebase.json`・`.firebaserc`(別名 `dev` = `command-battle-dev`(仮)、`prod` = `ursula-fight`)。
3. 設計書の「作るもの・直すもの」すべて: `loginEmail`・`decide`(テスト付き)、ルールの `private/session`・`private/save`、`firebase.js` のクラウドのセーブ・session の見張り・パスワード、`sync.js`、閉じられない連携画面・「別の端末で開かれています」の画面、パスワード設定済みなら名前を変えられない(プロフィール・フレンド)、`cb-friends` の廃止。
4. 「データの書き出し・読み込み」は残してある(移行の段取り 7 番目まで消さない)。

## 中田さんがやること
1. 開発用の Firebase プロジェクトを作る。Authentication で Google・匿名・メール/パスワードを有効にし、Firestore を作る。
2. 設定値(プロジェクトの設定 → マイアプリ の `firebaseConfig`)とプロジェクト ID を Claude に渡す → Claude が `DEV` と `.firebaserc` の `dev` を直す。
3. 開発用プロジェクトの Authentication →「承認済みドメイン」に `dev.<Cloudflare Pages のプロジェクト名>.pages.dev` を足す。
4. Cloudflare Pages にこのリポジトリをつなぐ。`dev` ブランチのプレビューに Cloudflare Access をかける。
5. 開発用にルールを公開する:
   ```
   npm i -g firebase-tools   # 初回だけ
   firebase login            # 初回だけ
   firebase deploy --only firestore:rules -P dev
   ```
6. 下の「スマホで確かめる」。
7. 問題がなければ、本番のルール公開(`firebase deploy --only firestore:rules -P prod`)と、`dev` を `main` へマージ。マージのときに、お知らせ `cloudsave` の id・日付を公開日に直し、版の印を上げる。

## スマホで確かめる(設計書「確かめること」)
すべて `https://dev.<プロジェクト名>.pages.dev` で行う。
1. **連携してほかの端末でログイン**: iPhone のホーム画面アプリで開く → 連携画面で「名前とパスワードを設定する」→ PC で開き「名前とパスワードでログイン」→ 同じ手持ちが出る。
2. **最後に遊んだ分が残る**: PC でガチャを1回 → スマホで開き直す → 増えている。スマホで飴を使う → PC で開き直す → 減っている。
3. **別の端末で開いたら止まる**: スマホで開いたまま PC で開く → スマホに「別の端末で開かれています」。スマホで「この端末で続ける」→ PC で進めた分が出る。
4. **止まった端末が上書きしない**: 3 の後、スマホをスリープ → PC で遊ぶ → スマホを戻して操作 → PC で開き直しても PC の進み具合のまま。
5. **同じ名前は断られる**: 別の端末(シークレットウィンドウ)で「はじめから遊ぶ」→ 1 と同じ名前でパスワードを設定 →「その名前はもう使われています」。
6. **圏外の分が送られる**: 機内モードで遊ぶ → そのまま機内モードを切る → 少し待って PC で開く → 増えている。
7. **ログイン失敗の表示**: 間違ったパスワードでログイン → 分かる言葉で断られる(メール列挙保護が有効でも同じ表示になる)。
