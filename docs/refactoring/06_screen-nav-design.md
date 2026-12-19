# 段1 画面の仕組み(設計案)

- 状態: 案(2026-12-19。ユーザーの承認待ち)
- 元: docs/refactoring/04_survey-2026-12-19.md の 1・3・9(問題 1・4・6)
- 安全網: docs/refactoring/05_safety-net-ui.md(`scripts/ui-check.py`)

## 今の問題

- 戻り先を画面ごとの変数で覚えている(`shopFrom` `teamsFrom` `eventFrom` `friendsFrom` `profileFrom` `newsFrom`、`menuBack` `saveAtMenu`、ボタンの `onclick`)。画面が増えるたびに変数が増え、食い違いが起きる
- 画面の「開く・描き直す・閉じる」の形がばらばら(24画面のうち描き直しを持つのは3画面)。セーブが変わったときの描き直しは main.js の `storage` の処理が画面名で振り分けている
- 選ばれている下のタブは「今の画面の親」で決めているので、別のタブから開いた画面では違うタブが光る

## 形

### 画面の定義(1画面に1つ)

```js
// 例: src/ui/screens/deep.js(段1では main.js の中の表でもよい。段3でファイルに分ける)
export default {
  id: 'deep',
  title: '深層解放',          // 上の帯のタイトル
  tabbar: true,               // 下のナビと上の帯を出すか(battle・lobby・account は false)
  root: false,                // true は下のナビの5つ(home/upgrade/gacha/shop/arena)
  open(params, ctx) {         // 画面を作って出す。params は開くときに渡した値({ charId } など)
    ...
    return {                  // 開いている間の後始末と描き直し(どちらも無くてよい)
      refresh(save) { ... },  // セーブが変わった。無ければ open をもう一度呼ぶ
      close() { ... },        // 画面を離れる(タイマー・音・動く背景を止める)
    };
  },
};
```

### 画面の履歴 `src/ui/nav.js`(DOM に触らない。Node でテストできる)

```js
const nav = createNav({ screens, render });   // render(画面, 状態) が DOM を切り替える
nav.tab('arena')               // 下のナビ: 履歴を [arena] にし直す
nav.go('event', params)        // 進む: 履歴に積む
nav.back()                     // 戻る: 1つ前を出す(前の画面の params で)
nav.replace('lobby', params)   // 今の画面を差し替える(戻ると、その前へ)
nav.saveChanged(save)          // 今の画面の refresh(無ければ開き直す)
nav.current()                  // { id, params }
```

決まり:

| 何 | 決め方 |
|---|---|
| 戻る矢印 | 履歴が2つ以上あるとき出す。押すと `back()` |
| 選ばれている下のタブ | 履歴のいちばん下(どのタブから入ったか) |
| メニュー | 履歴に積む画面の1つ。閉じる = `back()`。下の画面は閉じずに残す(選びかけの編成や開いた詳細が消えない) |
| メニューの間にセーブが変わった | 戻ったときに `refresh`(今の `saveAtMenu` の比べ方をやめる) |
| ダイアログ・キャラ詳細などの重ね表示 | 履歴に入れない(今のまま) |
| バトル・ロビー | `tabbar: false` の画面として積む。終わったら `back()`(通常戦・塔・イベント・フレンドの元の画面へ)。「もう一度戦う」は `replace` |
| 画面を離れるとき | 前の画面の `close()` を必ず1回呼ぶ(対戦・演出・動く背景の止め忘れを防ぐ) |

消えるもの: `*From` の変数6つ、`menuBack` `saveAtMenu`、`setBack` を画面ごとに呼ぶ処理、`storage` の処理の画面名の振り分け、`TABS` `TAB_OF` の親子表(各画面の定義へ)。

## 既知の不具合の直り方(段1で見た目・移り方が変わるのはここだけ)

| 経路 | 今 | 段1の後 |
|---|---|---|
| 深層解放 → メニュー → データ置換 → 閉じる | 古い画面が残り、戻る矢印が消える | 深層解放をそのキャラで開き直す。キャラがいなければキャラ一覧へ |
| ガチャ → 編成 → 戻る | 強化・編成へ | ガチャへ |
| バトル → イベント | 下のタブはホームが光る | バトルが光る |

`ui-check.py compare` で出る差は、この3つの経路だけになるはず。ほかに差が出たら、それは壊したもの。

## 進め方

1. `src/ui/nav.js` と `tests/nav.test.js`(履歴・戻る・選ぶタブ・メニュー・refresh/close の呼ばれ方)。この時点ではまだ使わない
2. 下のナビの5画面と、それぞれの子画面を `nav` に載せ替える(`*From` を1つずつ消す)。毎回 `ui-check` で比べる
3. メニュー・お知らせ・プロフィール・フレンド・バトル・ロビーを載せ替え、`menuBack` `saveAtMenu` を消す
4. セーブの変化を `nav.saveChanged` に一本化(段2のセーブの窓口とつなぐ口だけ作る)

各段で `npm test` と `ui-check.py compare`。差は上の3経路だけであることを確かめてからコミットする。

## この設計で捕まえられないこと

- 実機の iPhone のタッチ・回転・戻るジェスチャー(ブラウザの戻るボタンは今も使っていない。段1でも使わない)
- 同期中に画面を止める処理(`blockedNow`)と通信対戦の途中の画面の切り替わりは、`ui-check` が実際の通信をしないので比べられない。手で確かめる
- `ui-check` の経路に入っていない移り方(17経路以外)
