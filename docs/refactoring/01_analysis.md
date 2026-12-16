# リファクタリング フェーズ1: 調査結果

調査日: 2026-12-16 / 対象コミット: `bb45d63`(main、未 push のコミットを含む)
このフェーズではコードを変えていない。

## 1. 全体像

### 使用技術
- 素の JavaScript(ES Modules)。ビルドなし・フレームワークなし・npm 依存なし(`node_modules` も無い)
- ブラウザで `index.html` を直接配信(GitHub Pages)。外部ライブラリは CDN の PeerJS と、`src/net/firebase.js` が読む Firebase だけ
- テスト: `node --test tests/*.test.js`(Node 標準のテストランナー)。型チェック・lint は無い
- `.devflow-verify.json` があり、応答の終わりに `npm test` が通ることをフックが確かめる

### 規模
| 区分 | ファイル数 | 行数 |
|---|---|---|
| src/*.js | 73 | 約 7,100(main.js 789 を含む) |
| tests/*.js | 41 | 4,772(テストは 435 件。すべて通る) |
| CSS | 2 | 1,304(style.css 599 / ui.css 705) |
| index.html | 1 | 290(画面の骨組みと importmap) |

### ディレクトリとレイヤー
```
src/main.js       エントリーポイント。画面切り替え・タブ・ホーム・CPU戦・設定・お知らせ・各画面の配線
src/data/         キャラ・バランス値などの定義(characters / balance / deep / power / meta-teams / validate)
src/battle/       戦闘エンジン(DOM なしの純粋なロジック)
                  state(ユニット生成)→ commands(コマンドの正規化・行動順)→ turn(1ターン解決)
                  → effects(技の効果)/ damage(ダメージ式)/ traits(特性)/ ai(CPU の思考)/ session(締切・提出)/ rng
src/game/         メタゲーム(DOM なし): セーブ・ガチャ・育成・覚醒・深層解放・CPU の強さ・プロフィール・フレンド
src/net/          オンライン対戦: protocol / host / guest / peer(PeerJS)/ firebase
src/ui/           画面。DOM を触るもの(battle-screen, *-screen, lobby, modal)と、DOM を触らない表示用の計算
                  (timeline / log / describe / picker / rulebook。テストあり)
```

### 主なデータの流れ
1. **起動**: `main.js` が `loadSave(localStorage)` でセーブを読み、`normalize()` で形を整える。以後の `setSave()` が `writeSave()` で書き、別タブの変更は `storage` イベントで受ける
2. **CPU 戦**: `startPractice()` → `createBattle(mine, buildCpuTeam(...))` → `runCpuBattle()` が `createSession`、250ms の `setInterval` で `tick`、`mountBattle()` が UI
   → 1ターンは `submit()` → `resolveTurn(state, commands, rng)` が `{ state, events }` を返す
   → `battle-screen` が events を `buildTimeline()` で演出の拍に変えて再生 → 決着で `applyOutcome` と `recordBattle` を通して `setSave`
3. **オンライン対戦**: `ui/lobby.js` の `startOnline()` → host 側が `net/host.js`(session を持つ)、guest 側は `net/guest.js`(表示用の view だけ)。通信は `net/peer.js`、形は `net/protocol.js`(版 7)
4. **乱数**: 戦闘・ガチャ・CPU はどれも `rng` を引数で受ける(`Math.random` は呼び出し側の main.js や lobby.js などが渡す)。テストは `makeRng(seed)` と `seq()` で再現できる

## 2. よい点(壊さずに残すもの)
- **戦闘エンジンはすでに UI から分かれている**。`src/battle` は DOM に触れず、乱数も注入済み。依頼にある「戦闘ロジックを UI から分離」は、エンジンについてはほぼ済んでいる
- **データ定義もロジックから分かれている**(`data/characters.js` はヘルパー関数で技を作る宣言的な表、`data/balance.js` が数値をまとめている)
- 循環依存は無い(スクリプトで確かめた)
- テストが厚い。特にターン解決・技の効果・特性・セーブの正規化・ガチャ・育成・プロトコル・ピッカー・タイムライン

## 3. 問題点

### 3.1 巨大なファイル・関数(目安: 関数 50 行超、ファイル 500 行超)
| 場所 | 行数 | 中身 |
|---|---|---|
| `src/main.js`(ファイル) | 789 | 画面遷移・タブ・ホーム・CPU 戦・裏モード・試合中の記録・オンライン・フレンド・設定・お知らせ・招待が1ファイルに入り、モジュール全体の変数(`save`, `settings`, `cpuLv`, `hard`, `liveId`, `view`, `*From` など)を共有している |
| `src/ui/battle-screen.js` `mountBattle` | 520 | クロージャ1つに、骨組みづくり・ユニット描画・コマンド操作・長押し詳細・演出の再生・結果画面・後片付けが入っている。状態は `let` 12 個ほど |
| `src/ui/friends-screen.js` `createFriends` | 302 | 同じくクロージャ1つ(Firebase の呼び出しと DOM の組み立てが混ざっている) |
| `src/ui/roster-screen.js` `openRoster` | 284 | 一覧・詳細・振り分け・レベル・覚醒のサブ画面を内側に持つ |
| `src/ui/lobby.js` `startOnline` | 213 | host と guest の両方の流れと画面の扱い |
| `src/ui/timeline.js` `buildTimeline` | 193 | DOM なしの純粋関数。テストは 31 件 |
| `src/ui/deep-screen.js` `openDeep` | 160 | |
| `src/ui/rulebook.js` `rulebook` | 119 | ほぼ文章のデータ(問題は小さい) |
| `src/battle/effects.js` `applySkill` | 86 | 技の種類ごとの分岐が1関数にある |
| `src/battle/turn.js` `resolveTurn` | 82 | 必殺技の連携・アンカー・スモール・先制の並べ替えが入り組んでいる |
| `src/data/meta-teams.js` | 677 | スクリプトが書き出す表(手で直さない)。対象外 |
| `ui.css` / `style.css` | 705 / 599 | 対象外とする(今回は JS が対象) |

### 3.2 重複
- **DOM の小さなヘルパー**: `const el = (tag, cls, text) => ...` が 8 ファイルに同じ形で、`const $ = id => document.getElementById(id)` が 8 ファイルにある(main.js の中にも `el`・`mk` として2回)
- **シャッフル**: `main.js:450` の `mix` と `main.js:466` の `shuffle` が同じ実装
- **CPU に B 側を動かさせるループ**(`runCpuBattle`)と、`lobby.js` の host のループ(`setInterval` で 250ms ごとに tick と残り時間)が似た形
- **戦闘力の合計**: `main.js` の `myTotal()` と `startPractice()` の中の `total` が同じ計算
- **localStorage の小さな読み書き**(try/catch で包んで JSON にする)が `cb-cpu-level`・`cb-hard`・`cb-live`・`cb-turn`・`cb-news-seen` ごとに別々に書かれている。`storage` 変数を使う所と `localStorage` を直接使う所が混ざっている

### 3.3 マジックナンバー
- バランスの数値は `BALANCE` にまとまっていて問題は少ない
- UI の時間が散らばっている: 250ms(タイマーの更新。main.js と lobby.js)、350ms(`justShown`)、400ms(deep-screen)、450ms(`LONG_PRESS_MS`。これは定数になっている)、8000ms(lobby の `awayRecently`)、60s(friends の申請数)
- CPU の強さの言葉(`cpuWord`。`n <= 2` など)が main.js にある

### 3.4 グローバル状態への依存
- `main.js` のモジュール全体の `let` が約 20 個あり、どの関数からも読み書きされる。画面モジュールには `getSave`・`setSave`・`show`・`audio` をコールバックで渡しているので、依存の向き自体は整っている
- 画面モジュールは `index.html` にある決まった id(`$('fr-msg')` など)に頼っている。DOM の構造は `index.html` と JS の両方に分かれている

### 3.5 責務の混ざり・レイヤー違反
- `src/game/friends.js` が `src/net/host.js` の `knownFighter` を読んでいる(game → net)。`knownFighter` は通信に関係のない「理論値を超えないかの検査」なので、`data/validate.js` か `game/` にあるのが自然
- `main.js` に、CPU 戦の精算・裏モードの解禁・試合中の記録(`beginMatch`/`settle`)というゲームのルールと、DOM の描画が一緒にある
- `friends-screen.js` が Firebase の呼び出しと画面を両方持っている

### 3.6 命名・コメントの不統一
- `turn.js` の `judge()` の中で、ローカル変数 `pick` が import した `rng.pick` を隠している
- 画面を開く関数の名前がばらばら: `openX` / `createFriends` / `mountBattle` / `startOnline` / `drawX` / `renderX`
- 古いコメント: `effects.js:113` に「身代わりならそちら」(身代わりは `0c31e89` で削除済み)。`session.js:37` は「1分を数え始める」だが `TURN_MS` は 3 分
- テストの `tests/helpers.js` の `unit()` が古い形(`element`, `status: { poison: 0 }`)のままで、`dots`・`healBlock` などが無い

### 3.7 リファクタリングの前に知っておく制約
- **src に js ファイルを足す・消すと、`index.html` の importmap を `python scripts/make-importmap.py` で作り直す必要がある**(`tests/importmap.test.js` が確かめる)。ファイルを分けるステップでは毎回これが付く
- importmap の版の印(`?v=20261216b`)は、配信しても古いキャッシュが残らないようにするためのもの。リファクタリングを公開するときは版の印を上げる必要がある(上げることで挙動は変わらないが、公開の判断はユーザーに確かめる)
- UI(DOM を触るモジュール)にはテストが無い。jsdom などを入れないと特性テストを書けない。npm 依存はいまゼロ

## 4. 既存テスト
- 実行: `npm test`(約 2 秒。435 件すべて通る)
- テストのあるモジュール: battle の全部(traits は他のテストから間接的に)、game の全部、data、net(firebase を除く)、ui のうち DOM を触らないもの(timeline・log・describe・picker・rulebook・audio・icons・portrait)
- テストの無いモジュール: `main.js`、`ui/battle-screen`・`friends-screen`・`roster-screen`・`lobby`・`gacha-screen`・`deep-screen`・`stones-screen`・`team-screen`・`profile-screen`・`char-detail`・`modal`、`net/firebase`
- 依頼にある優先対象との対応:
  | 対象 | いまのテスト | 足りないもの |
  |---|---|---|
  | ダメージ計算 | damage / effects / rules-v* | ほぼ十分 |
  | スキル効果 | effects / heal / special / rules-v* | 実キャラ全員の全技を通しで記録したものが無い |
  | ターン順・行動順 | commands / turn | 同上(連携・アンカー・スモール・先制の組み合わせ) |
  | 勝敗判定 | turn(judge)/ outcome | ほぼ十分 |
  | SR/SSR のステータス | data / growth / power / awaken | 全キャラ×レベル×覚醒の表を丸ごと記録したものが無い |
  | セーブ/ロード | save(16 件) | 書き出しと読み込みの往復、古い形からの移行を丸ごと固定したものは一部だけ |
  | **UI の動き** | なし | DOM のテスト環境が無い |

## 5. 発見事項リスト(未修正。直すかどうかはユーザーが決める)
| # | 場所 | 内容 | 種類 |
|---|---|---|---|
| F1 | `ui/rulebook.js:28` と `main.js` の `runCpuBattle` | ルールブックは「CPU戦・編成戦は時間制限なし」と書くが、`runCpuBattle` は `createSession`(締切 `TURN_MS` = 3 分)と `tick` を使い、`setRemaining` で残り時間も出している。3 分たつと選びかけの技で進むように読める | 仕様と説明のずれの疑い |
| F2 | `battle/session.js:37` | コメントは「1分」、実際は `TURN_MS = 180000`(3分) | コメントが古い |
| F3 | `battle/effects.js:113` | 「身代わりならそちら」のコメント。身代わりは削除済み(`hitId` はいまは「かばう」で変わる) | コメントが古い |
| F4 | `tests/helpers.js` の `unit()` | 実際のユニットの形と違う(`element`・`status` があり、`dots`・`healBlock`・`deep`・`caffeine` が無い)。このヘルパーを使うテストは本物と違う形で通っている可能性がある | テストの信頼性 |
| F5 | `main.js` の `cpuLv`・`hard`・`newsSeen` | `storage` 変数(読めなければ null)を使わず `localStorage` を直接使っている。try/catch で包んでいるので、いまは害が無い | 不統一 |
| F6 | `main.js:129` | `DEEP_READY = false` の切り替えスイッチが残っている(深層解放を隠しているのか、もう不要なのか) | 仕様の確認 |
| F7 | `main.js` の `fighter()` | ランダムな編成(編成なしの CPU 戦)は `level`・`deep` を持たない Lv1 の素の値になる。意図どおりか | 仕様の確認 |

## 6. 改善計画(優先度 = 影響の大きさ × リスクの低さ)

**方針**: エンジンはすでにきれいなので、大きく作り直さない。手を入れるのは「テストで守れる所から、小さく」。UI の大きな分割は、DOM のテスト環境を入れるかどうかをユーザーが決めてからにする。

### フェーズ2(安全網)で作るもの
1. **戦闘のゴールデンテスト**: 実キャラ全員を混ぜたシード固定の対戦を数百試合回し、ターンごとの events と最終 state を丸ごと記録したファイル(`tests/golden/battles.json`)と照らし合わせる。CPU の思考(`cpuCommands` の smart あり・なし)も入れる
2. **キャラ表のゴールデンテスト**: 全キャラ × レベル(1・中間・最大) × 覚醒 0〜5 × 振り分けありなしのステータスと戦闘力を記録する
3. **セーブの往復テスト**: 代表的なセーブ(新規・古い版・壊れたもの・知らない項目つき)を `normalize` → `exportSave` → `importSave` で丸ごと記録する
4. **ガチャ・CPU の編成のゴールデンテスト**: シード固定で `pull` と `buildCpuTeam` の結果を記録する
5. (ユーザーの判断次第)jsdom を devDependency に入れて、`mountBattle` に固定の events を流したときの DOM を記録する

### フェーズ3 の候補(上ほど先にやる)
| 順 | 内容 | 効果 | リスク | テストで守れるか |
|---|---|---|---|---|
| R1 | 古いコメントを直し(F2・F3)、`judge()` の `pick` の名前の重なりを解く | 小 | ごく低い | ○ |
| R2 | `knownFighter` を `data/validate.js`(か `game/`)へ移し、`net/host.js` から読み直す。レイヤー違反がなくなる | 中 | 低い | ○(friends / host のテスト) |
| R3 | DOM ヘルパー(`el`・`$`)を `ui/dom.js` にまとめる。main.js のシャッフルを1つにする | 中 | 低い(importmap を作り直す) | △(DOM のテストは無いが、置き換えは機械的) |
| R4 | localStorage の小さな読み書きを `game/prefs.js` のような1か所にまとめる(キーと形は変えない) | 中 | 低い | ○(新しい関数にテストを足せる) |
| R5 | main.js から DOM を触らないルール(CPU 戦の精算・裏モードの解禁・試合中の記録)を `game/` に関数として出す | 大 | 中 | ○(出した関数にテストを足せる) |
| R6 | `applySkill` を技の種類ごとの小さな関数に分ける(`resolveTurn` は並べ替えの所だけ関数に出す) | 中 | 中 | ◎(ゴールデンテスト) |
| R7 | main.js を画面ごとに分ける(home / practice / settings / news / invite)。依存はコールバックで渡す | 大 | 中〜高 | ×(DOM のテストが無いと手で確かめるしかない) |
| R8 | `mountBattle` を骨組み・ユニット描画・コマンド操作・再生に分ける | 大 | 高 | ×(同上) |
| R9 | `createFriends` / `openRoster` / `startOnline` を同じ形で分ける | 中 | 高 | ×(同上) |

R1〜R6 はテストで守れるので、まずここまでを進めたい。R7〜R9 は jsdom を入れるか、ユーザーが実機で毎回確かめるかを決めてから着手する。

### ADR が要りそうな判断
- DOM のテストに jsdom(npm 依存)を入れるか
- `src/ui` を「DOM を触るもの」と「表示用の計算」に分けるか(ディレクトリの構成)
- main.js をどの単位で分けるか

## 7. 進める前に決めてほしいこと
1. **作業ブランチ**: main には未 push のバランス調整のコミットがある。リファクタリングは `refactor/phase2-safety-net` のようなブランチに分けたい
2. **UI のテスト**: jsdom を devDependency に入れてよいか(入れないなら、R7〜R9 はやらないか、実機の確認を前提にする)
3. **公開**: リファクタリングのあと、版の印を上げて Pages に出すかは、そのときに相談する
