# 0007 画面は1画面1ファイルの定義と、履歴で戻る

- ステータス: 採用(2026-12-19。記録は 2026-12-25)
- 関連: `src/ui/nav.js`、`src/ui/screens/*.js`、`tests/nav.test.js`、`docs/refactoring/06_screen-nav-design.md`

## 背景
戻り先を画面ごとの変数(`shopFrom`・`teamsFrom`・`eventFrom` など)で覚えていて、画面が増えるたびに変数が増え、戻る先の食い違いが起きていた(調査 `04_survey-2026-12-19.md` §1)。
画面の「開く・描き直す・閉じる」の形もばらばらで、セーブが変わったときの描き直しを `main.js` が画面名で振り分けていた。

## 決定内容
- 画面ごとに `src/ui/screens/<id>.js` を置き、`{ id, title, tabbar, root, open(params, ctx) }` を出す。`open` は `{ refresh(save), close() }`(どちらも省略可)を返す
- 画面の履歴は `src/ui/nav.js` の `createNav` が持つ。DOM に触れないので Node でテストする
  - 下のナビ(`root: true` の5画面)は履歴を作り直す。ほかの画面は履歴に積み、戻るで1つ前に戻る
  - メニューを積むときだけ、下の画面を閉じずに残す
- セーブが変わったら `nav.saveChanged` を呼ぶ。表示中の画面は `refresh`、裏の画面は次に出すときに描き直す
- 上の帯の戻る矢印(`#topbar-back`)は、履歴が2つ以上あるときだけ出す

## 検討した他の案
- **ブラウザの履歴(history API・URL のハッシュ)**: ホーム画面のアプリでは戻るボタンが無い端末があり、招待リンクのハッシュとも混ざる
- **画面を作り直さずに隠すだけ**: 開いている間のタイマー・音・動く背景を止める場所がなくなる

## 結果・トレードオフ
- 戻り先は履歴から決まるので、入口が増えても変数は増えない
- 画面を足すときは `screens/` にファイルを足し、`index.html` に `<section>` を足し、`make-importmap.py` を回す。ui-check の `ROUTES` にも道筋を足す
