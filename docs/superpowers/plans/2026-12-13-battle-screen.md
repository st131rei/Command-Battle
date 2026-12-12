# バトル画面(WBS 工程5)Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** スマホ横持ちで遊べるバトル画面(3人分のコマンド選択・1分タイマー・行動ログの再生・HP/ゲージ表示・勝敗表示)を作り、通信なしの「練習」で1戦を最後まで遊べるようにする。

**Architecture:** 画面に依存しない部品(ログの文章化・コマンド選択の状態・ターン進行とタイマー)を `src/ui/` と `src/battle/session.js` に純粋関数で作ってテストし、DOM を触るのは `src/ui/battle-screen.js` と `src/main.js` だけにする。`session.js` は工程6でホスト側のターン進行にそのまま使う(両者のコマンドを `mergeCommands` でまとめ、揃うか時間切れで `resolveTurn`)。

**Tech Stack:** 素の HTML/CSS/ES Modules(ビルドなし)/ `node:test` / 依存なし

**Spec:** `docs/superpowers/specs/2026-12-12-command-battle-design.md`(5.6・6 が対象)。受け入れ基準は Vault の案件ノート `03_Projects/Command-Battle.md`

## Global Constraints

- スマホ**横持ち**・タップ操作(2026-12-13 縦持ちから変更)。横 640〜932px × 縦 300〜430px で横スクロールが出ず、バトル画面は縦スクロールもなしで1画面に収まる。縦向き(`orientation: portrait`)のときは画面全体に「横にしてね」を出す
- 画面構成は設計書 6 の図: 左に味方3人、右に相手3人(HP・ゲージ)、中央にログ、下の帯にタイマー・「n/3人目」・技4ボタン・「対象をタップ」
- 1ターン最大1分。両者が選び終えたら1分を待たずに進む。時間切れのキャラは技1・対象ランダム(選び終えたキャラの選択は活かす)
- 相手が何を選んだかは、処理が始まるまで画面に出さない
- 必殺技ボタンはゲージが必要量に達するまで押せない。MP が足りない技2・3も押せない
- キャラ画像は `assets/chars/<charId>.png`。無ければ属性色の四角+名前で表示し、画像を置けばそのまま変わる
- 見た目は作り手に任せる(暗めの背景・属性ごとの色)。既存ゲームの名前・用語・絵柄はなぞらない
- 通信・ガチャ・育成・編成画面は対象外。練習の相手(B 側)は毎ターン何も選ばない=全員技1・ランダム対象(設計の非ゴール「CPU 戦」を作るのではなく、画面の確認用)
- `src/battle/` は DOM に触れない

受け入れ基準(oracle)のうち、この計画で裏付けるもの:
- 1ターンの間、各自が自分の3人分のコマンドを選べ、相手が何を選んだかは処理が始まるまで画面に出ない(Task 3・5)
- 両者が選び終えると1分を待たずに処理が始まる。片方が選ばないまま1分経つと、未選択のキャラは技1で自動行動する(Task 4、自動テスト)
- 必要量に達するまで必殺技ボタンは押せない(Task 3)
- 有利属性・連携・特性などが「ログの数値・表示で確認」できること(Task 2 のログ文言)
- 同じターンに同じ側の2人が必殺技を撃つと「連携!」が表示される(Task 2)
- iPhone と Android の横持ちで横スクロールなし・タップで操作、縦持ちで「横にしてね」(Task 5、手動確認。受け入れ基準の変更はユーザー承認待ち)
- キャラ画像が無いキャラは色と文字で表示され、画像を置くとその画像に変わる(Task 5、手動確認)

## Review Focus

1. **タイマー切れと「選び終えた」が同時に来る / 時間切れ後に遅れてコマンドが届く**: ターンは1回だけ処理され、遅れたコマンドは次のターンに混ざらない → Task 4 のテスト
2. **選択途中で味方が倒れている・対象が倒れている**(前のターンで倒れたキャラ): 倒れた味方の番は飛ばし、倒れた敵は対象に選べない → Task 3 のテスト
3. **ログ再生中に次のターンの操作ができてしまう**: 再生が終わるまでコマンド欄は押せない → Task 5 の手動確認項目
4. **決着したターンのあとにタイマーが動き続ける / もう1ターン始まる** → Task 4 のテスト
5. **未知のイベント型**(エンジン側で将来増える): ログ化で例外を出さず読み飛ばす → Task 2 のテスト

---

## ファイル構成

| ファイル | 責務 |
|---|---|
| `src/battle/effects.js`, `src/battle/traits.js`, `src/battle/turn.js` | (変更)イベントに変化後の HP を載せる・必殺技でゲージが0になったイベント |
| `src/ui/log.js` | イベント → 日本語ログ1行 |
| `src/ui/picker.js` | 自分の3人分のコマンド選択の状態(純粋関数) |
| `src/battle/session.js` | ターン進行: 両者のコマンド受付・締切・`resolveTurn` 呼び出し |
| `index.html`, `style.css` | 画面の器と見た目 |
| `src/ui/portrait.js` | キャラ表示(画像 or 属性色の四角) |
| `src/ui/battle-screen.js` | バトル画面の描画・入力・ログ再生 |
| `src/main.js` | 起動・練習モードの組み立て |
| `assets/chars/.gitkeep` | 画像の置き場所 |

---

### Task 1: イベントに変化後の HP を載せる

**Files:**
- Modify: `src/battle/effects.js`, `src/battle/traits.js`, `src/battle/turn.js`
- Test: `tests/turn.test.js`, `tests/effects.test.js`, `tests/traits.test.js`(既存ファイルに追記)

**Interfaces:**
- Produces(既存イベントへの項目追加。他は変えない):
  - `damage` に `hp`(受けた側の、ダメージ適用直後の HP。復活前なので 0 もありうる)
  - `poison` に `hp`(毒ダメージ適用直後の HP)
  - `trait`(`reviveOnce` のときだけ)に `hp`(立ち上がった後の HP)
  - 必殺技を撃った時点で `{ type: 'gauge', unit, value: 0 }`(既存の gauge イベントと同じ形)

- [ ] **Step 1: 失敗するテストを書く**
```js
test('damage イベントの hp は受けた側の残りHP', ...)   // 結果の state と一致(その後に被弾が無い条件で)
test('poison イベントの hp', ...)
test('復活の trait イベントの hp は立ち上がった後の HP', ...)   // Math.ceil(460 * 0.3)
test('必殺技を撃つと gauge 0 のイベントが action の直後に出る', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS(既存80件も)
- [ ] **Step 5: Commit** — `git commit -m "バトル: イベントに HP を載せる"`

---

### Task 2: ログの文章化

**Files:**
- Create: `src/ui/log.js`
- Test: `tests/log.test.js`

**Interfaces:**
- Consumes: イベント(エンジン)、`getUnit`、`ELEMENT_NAMES` は使わない
- Produces: `formatEvent(event, state, mySide: 'A'|'B') => { text: string, kind: string } | null`
  - `state` は名前を引くためだけに使う(ユニットの `name`)。表示名は `name` に、自分側なら何も付けず、相手側なら先頭に「相手の」を付ける
  - `kind` は CSS 用: `'action'|'damage'|'crit'|'good'|'bad'|'combo'|'friendship'|'trait'|'end'|'info'`
  - 文言(`{a}` 行動者、`{t}` 対象、`{n}` 数値):

| type | text | kind |
|---|---|---|
| action | `{a}の「{name}」!` | action |
| damage | `{t}に {n} ダメージ` +(elem>1 なら ` (効果ばつぐん)`、<1 なら ` (いまひとつ)`)+(crit なら先頭に `会心! `) | crit / damage |
| faint | `{u}は倒れた` | bad |
| gauge | null(表示しない) | — |
| retarget | null | — |
| mod | `{u}の{stat名}が{上がった/下がった}`(mult>1 で上がった) | good / bad |
| miss | `{t}には効かなかった` | info |
| status(poison) | `{u}は毒になった` | bad |
| poison | `{u}は毒で {n} ダメージ` | bad |
| cover | `{g}が{f}をかばった` | info |
| counter | `{u}の反撃!` | action |
| stance | guard: `{u}は味方をかばう構え` / counter: `{u}は反撃の構え` | info |
| combo | `連携! ×{mult}`(例 `連携! ×1.2`) | combo |
| friendship | `友情技「{name}」!` | friendship |
| trait | reviveOnce: `{u}は立ち上がった!` / poisonImmune: `{u}は毒を受けつけない` / counterChance: `{u}の特性:反撃` / firstStrike: `{u}の特性:先制` | trait |
| end | 自分の勝ち `勝利!` / 負け `敗北…` / draw `引き分け` | end |
| 未知の type | null | — |

  - stat名: `atk 攻撃力` / `def 防御力` / `spd 素早さ` / `foc 集中力`

- [ ] **Step 1: 失敗するテストを書く** — 上の表の行ごとに1テスト(相手側の「相手の」付き、会心・ばつぐん・いまひとつの組み合わせ、end の視点の違い、未知の type で null)
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "画面: ログの文章化"`

---

### Task 3: コマンド選択の状態

**Files:**
- Create: `src/ui/picker.js`
- Test: `tests/picker.test.js`

**Interfaces:**
- Consumes: `aliveUnits`, `enemySide`, `skillsOf`, `canUseSkill`(state.js)
- Produces(すべて新しいオブジェクトを返す純粋関数):
  - `createPicker(state, side) => Picker` — `{ side, order: string[](自分の生存ユニット ID 順), index: 0, picks: {}, pendingSkill: null }`
  - `currentUnit(picker) => string | null`(全員選び終えたら null)
  - `skillOptions(state, picker) => Array<{ index, name, enabled }>`(現在のユニットの4技。`enabled = canUseSkill`)
  - `chooseSkill(state, picker, index) => Picker` — `enabled` でなければそのまま返す。対象が要らない技(`self`/`enemyAll`/`allyAll`)はその場で確定して次のユニットへ。要る技は `pendingSkill` に入れる
  - `targetOptions(state, picker) => string[]` — `pendingSkill` があるとき、その技が狙える生存ユニット ID(`enemy` → 敵の生存、`ally` → 味方の生存)。無いとき `[]`
  - `chooseTarget(state, picker, unitId) => Picker` — `targetOptions` に無ければそのまま返す。あれば確定して次へ
  - `back(picker) => Picker` — `pendingSkill` があれば取り消し、無ければ1人前に戻ってその選択を消す
  - `isComplete(picker) => boolean`
  - `commandsOf(picker) => Record<unitId, { skill, target }>`(確定済みのぶんだけ)

- [ ] **Step 1: 失敗するテストを書く**
```js
test('生存している自分の3人を順に選ぶ。倒れた味方は飛ばす', ...)
test('MP不足の技・ゲージ不足の必殺技は enabled: false で、選んでも進まない', ...)
test('単体技は対象待ちになり、生存している敵だけが対象候補', ...)   // 倒れた敵は候補に出ない
test('味方向けの技は味方が対象候補', ...)
test('全体技・自分技は対象なしで確定', ...)
test('back: 対象待ちを取り消す / 1人前に戻る', ...)
test('全員選ぶと isComplete、commandsOf が3件', ...)
test('途中までの commandsOf は確定ぶんだけ', ...)
test('相手側の情報(相手の選択)は Picker に入らない', ...)   // createPicker(state,'A') の結果に B の ID が picks に無い
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "画面: コマンド選択の状態"`

---

### Task 4: ターン進行とタイマー

**Files:**
- Create: `src/battle/session.js`
- Test: `tests/session.test.js`

**Interfaces:**
- Consumes: `resolveTurn`, `mergeCommands`
- Produces:
  - `TURN_MS = 60000`
  - `createSession(state, now: number) => Session` — `{ state, turn: state.turn, deadline: now + TURN_MS, submitted: { A: null, B: null } }`
  - `submit(session, side, commands, now) => { session, result: null | TurnResult }` — 同じ turn の受付中だけ受け付ける(既に出した側・決着後・別ターンのものは無視)。両側が揃ったらその場で処理
  - `tick(session, now) => { session, result: null | TurnResult }` — `now >= deadline` で未提出の側を `{}` として処理
  - `remainingMs(session, now) => number`(0 未満にならない)
  - TurnResult = `{ events, state }`。処理後の session は `state` を差し替え、`turn` を進め、`deadline = now + TURN_MS`、`submitted` を空に戻す。決着したら `deadline = Infinity`(以後 tick も submit も何もしない)
  - 乱数は `createSession` の第3引数 `rng` で受け取る(省略時 `Math.random`)
  - `submit` の `turn` 照合: 引数に `turn` を足す — `submit(session, side, commands, now, turn = session.turn)`。違えば無視(遅れて届いた前ターンのコマンド)

- [ ] **Step 1: 失敗するテストを書く**
```js
test('両側が出したら締切前でもその場で処理される', ...)
test('片側だけでは処理されない。締切で処理され、未提出側は技1', ...)   // 未提出側の action が全部 skillIndex 0
test('選び終えたキャラの選択は時間切れでも活かされる', ...)   // A0 だけ技2 を出して締切 → A0 は技2
test('同じ側の2回目の submit は無視', ...)
test('前のターンの番号付き submit は無視', ...)
test('処理は1回だけ: 締切ちょうどに submit が来ても二重にならない', ...)
test('決着後は tick も submit も何もしない', ...)
test('remainingMs は0で止まる', ...)
test('提出したコマンドは処理されるまで相手側に見えない(session.submitted は処理後に空)', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "バトル: ターン進行とタイマー"`

---

### Task 5: バトル画面と練習モード

**Files:**
- Create: `index.html`, `style.css`, `src/ui/portrait.js`, `src/ui/battle-screen.js`, `src/main.js`, `assets/chars/.gitkeep`

**Interfaces:**
- Consumes: Task 1〜4 のすべて、`createBattle`、`CHARACTERS`
- Produces:
  - `portrait(unit) => HTMLElement` — `<img src="assets/chars/<charId>.png">`。`error` で属性色の四角(名前の先頭1文字+ランク)に置き換える。属性色: fire `#e8604c` / wind `#4fbf84` / earth `#c79a4e` / water `#4a8fe0`
  - `mountBattle(root, { state, mySide, onSubmit(commands), onLeave() }) => { showTurn(result, session), setRemaining(ms), destroy() }`
    - 左列: 自分3人、右列: 相手3人(それぞれ画像・名前・HP バー・ゲージ バーを縦に並べる)、中央: ログ(新しい行が下、自動で最下部へ)。下の帯: `残り m:ss`、`n/3人目`、技4ボタン(技名と MP 消費、必殺はゲージ)、「対象をタップ」、戻るボタン
    - 高さは `100dvh` に収める(iPhone の横持ちはアドレスバー込みで縦 320px 前後になるため、キャラ1人ぶんの高さは画面高の約 1/4 まで)
    - 全員選んだら自動で `onSubmit(commandsOf(picker))`。提出後は「相手を待っています…」
    - `showTurn` はイベントを1件ずつ約0.6秒間隔で再生(ログ追記・HP/ゲージのバー更新・対象を一瞬光らせる)。「早送り」ボタンで残りを即時反映。再生中は技ボタン・対象タップを無効にする。再生後に新しい picker で次のターン
    - `end` を再生したら結果(勝利!/敗北…/引き分け)と「ホームに戻る」を出す
  - `main.js`: ホーム(タイトルと「練習」ボタンだけ)→ 練習: 仮キャラから A=`p1-ssr, p2-sr, p3-ssr`、B=`p2-ssr, p3-sr, p1-sr` で `createBattle`、`createSession`、B は毎ターン `{}` を即 submit、A は画面から。250ms ごとに `tick` と `setRemaining`

- [ ] **Step 1: 画面を作る**(DOM なのでテストは手動。ロジックは Task 2〜4 に寄せてある)
- [ ] **Step 2: ローカルで起動する** — Run: `npx --yes http-server -p 8080 -c-1 .`(または `python -m http.server 8080`)
- [ ] **Step 3: 手動確認(844×390 と 667×320 の横長で)** — 各項目を確認して ledger に結果を書く
  - 横スクロールも縦スクロールも出ない(`scrollWidth <= innerWidth` かつ `scrollHeight <= innerHeight`)
  - 390×844 の縦長にすると「横にしてね」が出る
  - 3人分を選ぶと「相手を待っています…」を経てログ再生が始まる
  - 再生中は技ボタンが押せない(Review Focus 3)
  - 必殺技ボタンはゲージ満タンまで押せない。MP が足りない技は押せない
  - 何も押さず1分待つと、自分の3人が技1で動く
  - 画像が無いと色と文字、`assets/chars/p1-ssr.png` を置くと画像になる
  - 1戦を最後まで遊べて、結果とホームに戻るボタンが出る
- [ ] **Step 4: `npm test` が通ることを確認**(既存テストを壊していない)
- [ ] **Step 5: Commit** — `git commit -m "画面: バトル画面と練習モード"`
