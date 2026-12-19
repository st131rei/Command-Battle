> 2026-12-18 Codex による独立分析(dev 2746609、読むだけ)。主な数値は Claude が裏取り済み(timeline.js の時間・host.js の 30 秒・キャラ絵 512×768・GPU)。そのほかは Codex の記述のまま。

# 育成・ガチャ・素材の現状分析

対象は現在の作業ツリー（`20261218p`）です。コード・設定・素材は一切変更していません。画像と音声はファイルを直接読み取って集計しました。画面表示についてはコードと CSS に基づく静的分析で、ブラウザ・iOS 実機での動作確認およびテストの実行は行っていません。

## 結論

- **育成演出を追加する最適な場所は `src/ui/grow-pop.js`。** キャラクター強化画面と編成から開く詳細画面で処理が共通化されている。
- 現在の育成フィードバックは、数字の即時更新・SE・トーストが中心。ガチャには既にカードの登場アニメーションがある。
- キャラ絵は全24枚が **512×768のJPEG**。既存画像を使った拡大・発光・カットインは実現しやすい。口などの独立したパーツは用意されていない。
- ボイスは197本、合計約11.40 MB。再生終了を受け取る仕組みは既にある。再生時間や再生開始時刻は現在の公開APIから取得できない。
- 初回事前キャッシュは約3.87 MB。画像を追加すると初回ダウンロード量に直接影響する。
- **`DEEP_READY` とイベント開始日時は開発用の値が直接書かれている。** 演出改修で公開条件を変えないことが重要。

---

# 1. 育成・ガチャのフィードバック

## 1.1 画面と処理の関係

```text
キャラクター強化画面
  roster-screen.js
    ├─ openLevel ───┐
    ├─ openPoints ──┼─ grow-pop.js ── game/growth.js 等
    ├─ openAwaken ──┘
    └─ onDeep ───────── deep-screen.js

編成などのキャラクター詳細
  char-detail.js
    ├─ openLevel ───┐
    ├─ openPoints ──┼─ 同じ grow-pop.js
    └─ openAwaken ──┘

覚醒石変換
  stones-screen.js

ガチャ
  gacha-screen.js ─── game/gacha.js
```

| ファイル | 担当 |
|---|---|
| `src/ui/roster-screen.js:20-58,135-153` | 所持キャラ一覧、詳細、育成ボタン、再描画 |
| `src/ui/grow-pop.js:35-197` | 育成可能判定、ステータス、Lv強化、覚醒 |
| `src/ui/char-detail.js:38-64,85-100` | 共用キャラ詳細、育成ボタン、理論値表示 |
| `src/ui/deep-screen.js:19-169` | 深層解放、引き直し、まとめて引く |
| `src/ui/stones-screen.js:10-70` | 覚醒石の一括変換 |
| `src/ui/gacha-screen.js:14-29,95-157` | ガチャ選択、抽選、結果カード |

強化画面では `onChange: () => render()`、詳細画面では `onChange: () => { fill(); grow.onChange?.(); }` が渡される。

つまり、`grow-pop.js` で成功時の演出を共通化すれば、両方の入口に反映できる。

根拠は `src/ui/roster-screen.js:149-153`、`src/ui/char-detail.js:85-98`。

---

## 1.2 操作ごとの一覧

ここでの「専用アニメなし」は、強化成功に対応する独自の発光・カウントアップ・キャラ演技などが見当たらないという意味。共通のトースト表示やボタンの視覚効果は含めていない。

| 操作 | 現在の画面フィードバック | 音 | 専用アニメ | 演出の主な差し込み位置 |
|---|---|---|---|---|
| Lvアップ | Lv前後の予告、確定後に到達Lvのトースト | `se-buff` | なし | `grow-pop.js:135-140` |
| 経験値獲得 | 経験値増加予告、Lv据え置きなら獲得量トースト | `se-buff` | なし | `grow-pop.js:115-121,135-140` |
| ステータス振り | 数値・残りポイント・戦闘力を即更新 | `se-tap` | なし | `grow-pop.js:87-96` |
| 自動振り・振り直し | 全数値を再表示 | `se-tap` | なし | `grow-pop.js:95-96` |
| 覚醒 | 段階比較、必要素材表示、確定後トースト | `se-buff` | なし | `grow-pop.js:185-192` |
| 覚醒石交換 | 素材数と必要数を再表示 | `se-tap` | なし | `grow-pop.js:173-179` |
| 覚醒石一括変換 | 変換予告、確認ダイアログ、残数更新 | `se-buff` | なし | `stones-screen.js:53-59` |
| 深層を開ける | マス、効果、素材数を再表示 | `se-buff` | なし | `deep-screen.js:26-29,68-72` |
| 深層引き直し | マスと効果を置換、必要時に事前確認 | `se-buff` | なし | `deep-screen.js:75-82` |
| 深層まとめて | 回数・消費・成否・最終効果の結果モーダル | 成功 `se-buff`、不成立 `se-tap` | なし | `deep-screen.js:132-137` |
| 最大強化 | 選択量・到達段階を最大に変更 | 選択自体は専用SEなし | なし | `grow-pop.js:127,171` |
| ガチャ | 結果オーバーレイ、順次カード登場 | SSR `se-cutin`、その他 `se-tap` | あり | `gacha-screen.js:140-152` |

以下、特に演出実装で必要になる値を詳しく整理する。

## 1.3 レベルアップ・経験値獲得

### 現在の処理

`openLevel(id, { getSave, setSave, audio, onChange })`

`src/ui/grow-pop.js:103-145`

1. 現在の所持キャラデータ `own0` を取得。
2. 所持飴とLv上限までの必要数から使用可能最大数を算出。
3. 初期選択数を「次のLvに届く数」にする。
4. ±・長押し・最大で使用数を変更。
5. 現在Lvと使用後Lv、獲得経験値、次Lvまでの残量を表示。
6. 確定時に `feedCandy` を実行。
7. 保存、SE、親画面更新、トースト。

現在のトーストは次の2通り。

- `○○ が Lv 12 になりました`
- `○○ の経験値 +100`

Lvが上がったときは到達Lvだけが表示され、上昇Lv数や獲得ポイント数はトーストに含まれない。

### 使用できる値

| 値 | 取得元 |
|---|---|
| キャラID | `id` |
| 強化前の所有データ | `own0`、確定直前の `getSave().roster[id]` |
| 強化後の所有データ | `next.roster[id]` |
| 強化前Lv | `before` |
| 強化後Lv | `after` |
| 上昇Lv数 | `after - before` |
| 使用飴数 | `qty` |
| 獲得経験値 | `qty * GROWTH.expPerCandy` |
| Lv内経験値 | `levelOf(own.exp).into` |
| 次Lv必要経験値 | `levelOf(own.exp).need` |
| 獲得ポイント | `pointsTotal` の前後差 |
| 残り飴 | 保存前の `save.candy` と `next.candy` |

根拠は `src/ui/grow-pop.js:105-140`、`src/game/growth.js:6-31,51,79-84`。

### 重要な仕様

- 飴1個で経験値100。
- Lvごとに振り分けポイント3。
- 上限Lv50。
- 次Lvに必要な経験値は `10 * level + 10`。

`src/game/growth.js:6-13,22-31`

**Lvアップだけでは通常、HP・攻撃力などの実数値は上昇しない。** 基礎値と振り分け済みポイントから能力値を計算するためである。

`src/game/growth.js:59-69`

そのためLvアップ演出なら、例えば次の表示が実態に合う。

```text
LEVEL UP!
Lv 12 → 15

経験値 +500
振り分けポイント +9
```

HPや攻撃力の上昇演出は、実際にポイントを振った時点で出すのが自然。

### 差し込み位置

**第一候補は `src/ui/grow-pop.js:135-140`。**

保存直前に `const prev = getSave()` 相当で前状態を確保し、成功判定を通過してから前後差を演出へ渡せる。

`own0` はポップアップを開いた時点の値なので、確定時の正確な差分には確定直前のセーブを用いる方が安全。

---

## 1.4 ステータス上昇・自動振り・振り直し

### 現在の処理

`openPoints()` の内部に `refresh()` と `step(k, d)` がある。

`src/ui/grow-pop.js:47-100`

`refresh()` は以下を直接更新する。

- 残りポイント
- 戦闘力
- 各能力値
- 振ったポイント数
- 上限表示
- ±ボタンの有効状態
- 自動振り・振り直しの有効状態

対象能力は6種類。

`hp / mp / atk / def / spd / foc`

`src/game/growth.js:15`

1回の増減処理は以下の流れ。

```text
sv = getSave()
next = assign(sv, id, k, d)
変更なしなら終了
setSave(next)
se-tap
refresh()
```

`src/ui/grow-pop.js:87-94`

自動振りは `autoAssign`、振り直しは `resetPoints` を使用する。

`src/ui/grow-pop.js:95-96`

### 使用できる値

| 値 | 取得方法 |
|---|---|
| 変更対象 | `k` |
| 増減方向 | `d` |
| 変更前後ポイント | `sv.roster[id].points` / `next.roster[id].points` |
| 変更前後能力 | `statsOf(id, sv.roster[id])` / `statsOf(id, next.roster[id])` |
| 変更前後戦闘力 | `powerOf(id, own)` の前後差 |
| 未使用ポイント | `pointsLeft(own)` の前後差 |
| 対応する表示要素 | `rows` 内の `val`、`sub` |
| 上限 | `capOf(id, k)`、覚醒補正など |

`src/ui/grow-pop.js:60-96`

### 差し込み位置

- 個別増減は `src/ui/grow-pop.js:88-93`
- 自動振り・振り直しは `src/ui/grow-pop.js:95-96`
- 数字の視覚効果は `src/ui/grow-pop.js:71-83`

この画面は既存の `val.textContent` を更新する構造なので、数字に一時的な拡大・着色を付けやすい。

一方、長押しの連続入力がある。

`src/ui/grow-pop.js:18-34,63-64`

毎回大きなカットインやボイスを発生させると操作を妨げる。個別操作には短い数字の変化、自動振りには複数行の差分表示という使い分けが適している。

また、ポイント画面はモーダルを閉じた時点で親画面の `onChange()` を呼ぶ。

`src/ui/grow-pop.js:99`

---

## 1.5 覚醒

### 現在の処理

`openAwaken()`

`src/ui/grow-pop.js:148-197`

- 現在の覚醒段階と目標段階を表示。
- 専用覚醒石の手持ちと必要数を表示。
- ±・最大で目標段階を変更。
- 不足時には必要数を表示。
- 素材不足・最大到達時には実行ボタンを無効化。
- `awakenTo` 成功後に `se-buff`、親画面更新、トースト。

現在の成功表示は `○○ が覚醒 3 になりました`。

`src/ui/grow-pop.js:185-192`

### 使用できる値

| 値 | 取得元 |
|---|---|
| キャラ | `c`、`id` |
| 現在の覚醒 | `own.awaken`、確定直前の `getSave().roster[id].awaken` |
| 目標覚醒 | `target` |
| 実際の覚醒後 | `next.roster[id].awaken` |
| 到達可能段階 | `reach` |
| 必要覚醒石 | `need`、`goBtn.need` |
| 所持覚醒石 | `have`、`goBtn.have` |
| 前後の石数 | `stonesOf(prev, id)` / `stonesOf(next, id)` |
| 前後の能力値 | `statsOf` の前後 |
| 前後の戦闘力 | `powerOf` の前後 |

`src/ui/grow-pop.js:153-181,185-192`

覚醒は1段階ごとに全能力の補正が6.5%増える。最終値には丸めと深層補正も入る。

`src/game/growth.js:13,62-69`

したがって、演出で増加量を表示する場合は、単純に表示中の値へ6.5%を掛けると結果がずれる可能性がある。`statsOf` の計算結果同士の差分を用いるべき。

### 差し込み位置

**`src/ui/grow-pop.js:187-192` が最も適している。**

覚醒成功後に以下をまとめて表示できる。

- キャラ絵
- 覚醒段階の変化
- 6能力の実際の増加量
- 戦闘力増加
- 消費した覚醒石
- 覚醒5到達表示

複数段階を一度に覚醒できるため、常に `+1` と仮定しないこと。

---

## 1.6 深層解放

`src/ui/deep-screen.js:19-169`

### A. マスを開ける

`side(save)` 内の `unlockTile()` から `commit()` を呼ぶ。

`src/ui/deep-screen.js:56-73`

画面には現在の効果、必要な深層の雫、所持数の前後が出る。雫が足りないと操作不可。

成功時は `commit` が保存、`se-buff`、再描画を行う。

`src/ui/deep-screen.js:26-29`

取得できる値は以下。

- `charId`
- `slot`
- 解放前の `deepOf(own)[slot]`
- 解放後の `deepOf(next.roster[charId])[slot]`
- `unlockCost(slot)`
- `save.drops` / `next.drops`
- `tile.rank`
- `tileText(tile, slot)`

**演出位置は `deep-screen.js:26-29`。** 初回解放と引き直しを共通処理できる。

### B. 引き直し

`src/ui/deep-screen.js:75-82`

- 1回ごとの飴消費量と所持飴を表示。
- 現在Rなら即実行。
- R以外は現在の効果を失う確認ダイアログを表示。
- `rerollTile()` を実行して `commit()`。

取得できる値は旧タイル、新タイル、旧ランク、新ランク、消費飴、前後の能力値。

旧タイルは `side(save)` の `tile`、新タイルは `next` から取得できる。

**引き直しは能力が下がることもある。** 常に成功・強化扱いの表示にはしない方がよい。

また、`commit()` は400msの連打抑止を設けている。

`src/ui/deep-screen.js:23-29`

### C. まとめて引く

`bulk()`

`src/ui/deep-screen.js:94-142`

- 停止条件としてレアリティ、特殊効果または対象能力を選択。
- 最大試行回数を選択。
- 初期回数は購入可能回数と10回の小さい方。
- 現在のR以外の効果を失う場合は警告。
- `rerollUntil()` を1回呼ぶ。
- 結果を保存し再描画。
- `setTimeout(..., 0)` で結果モーダルを表示。

`src/ui/deep-screen.js:95-102,115-137`

| 結果値 | 意味 |
|---|---|
| `r.tries` | 実際に引いた回数 |
| `r.hit` | 停止条件を満たしたか |
| `r.save` | 最終セーブ |
| `t` | 最後に残ったタイル |
| `r.tries * rerollCost(slot)` | 実際に消費した飴 |
| `ranks / kinds / stats` | 選択した停止条件 |
| `max` | 設定した最大試行回数 |

**差し込み位置は `src/ui/deep-screen.js:132-137`。**

ここでは各試行の中間結果一覧を受け取っていない。実抽選を再実行して演出するのは避けるべき。

---

## 1.7 素材消費・覚醒石変換

素材ごとに保存先と処理が異なる。

| 素材 | 主な用途 | 前後値 |
|---|---|---|
| 飴 | Lv強化、深層引き直し | `save.candy` |
| 専用覚醒石 | 覚醒 | `stonesOf(save, id)` |
| 聖晶 | 覚醒石への交換 | `save.shards` |
| 深層の雫 | 深層の初回解放 | `save.drops` |
| 星片 | ガチャ | `save.stones` |

### 聖晶から覚醒石への交換

`src/ui/grow-pop.js:173-179`

`exchange(getSave(), id)` を実行し、成功時に保存・`se-tap`・親画面更新・ポップアップ再描画。

専用の成功トーストは見当たらない。

演出に使える値は `SHARD_PRICE[c.rank]`、前後の `shards`、前後の覚醒石数。

### 覚醒石から聖晶への変換

`src/ui/stones-screen.js:37-65`

`render()` 内で次の値が計算されている。

- `sel` ― 対象キャラ一覧
- `count` ― 砕く石の総数
- `gain` ― 獲得聖晶数
- `checked` ― 選択状態
- `keep` ― 覚醒に必要な分を保護する設定

画面には聖晶の現在値と変換後の予告値が出る。実行前に元に戻せない旨の確認が入る。

確定時は `crushMany()` → `setSave()` → `se-buff` → `render()`。

結果トーストは見当たらない。

**差し込み位置は `src/ui/stones-screen.js:56-59`。**

素材変換後に「覚醒石 −12、聖晶 +○○」のような差分を表示するための値は既に揃っている。

---

## 1.8 最大強化と上限到達

「最大」には複数の意味がある。

| 操作 | 実際の意味 | 根拠 |
|---|---|---|
| Lv強化の最大 | 所持飴と上限から使用可能最大数を選択 | `src/ui/grow-pop.js:105-109,127` |
| 覚醒の最大 | 所持覚醒石で到達できる段階を選択 | `src/ui/grow-pop.js:155-171` |
| 深層まとめての最大 | 購入可能な試行回数を選択 | `src/ui/deep-screen.js:97-98,119-123` |
| ステータスの上限 | 能力別の上限に応じて増加操作を無効化 | `src/ui/grow-pop.js:76-85` |
| 詳細の最大値表示 | Lv50・覚醒5相当の理論値を閲覧 | `src/ui/char-detail.js:43-62` |

`growMarks()` はLv上限・覚醒上限のボタン無効状態も返す。

`src/ui/grow-pop.js:35-43`

注意点として、「最大」ボタンを押したタイミングでは強化が確定していない。上限到達演出は保存成功後に判定する。

また、`char-detail.js` の `opts.max` は表示用で、育成機能は無効になる。

```js
const grow = opts.grow && !opts.max ? opts.grow : null;
```

`src/ui/char-detail.js:43`

理論値プレビューを実際の最大強化達成と混同しないこと。

---

## 1.9 ガチャ演出

### 現在の流れ

`openGacha()` 内の `go(times)` が抽選を担当する。

`src/ui/gacha-screen.js:135-155`

1. バナーの開催状況を再確認。
2. ピックアップ変更時にはトーストを出して中断。
3. `pull(getSave(), times, Math.random, ...)` を実行。
4. 抽選失敗なら終了。
5. イベントガチャの場合はミッション回数も反映して保存。
6. `r.results.map(card)` で結果カードを作成。
7. 結果オーバーレイを表示。
8. SSRの有無によってSEを選択。
9. ガチャ画面を再描画。

### 現在の視覚演出

`card(r, i)`

`src/ui/gacha-screen.js:14-29`

- キャラ絵は `portrait(..., 'bust')`。
- レアリティ、名前、獲得内容を表示。
- 飴は専用アイコン。
- 各カードに `i * 80ms` の開始遅延。
- キャラカードを長押しすると詳細を開ける。

CSSは次の指定。

- `animation: gacha-in .35s ease-out both`
- 拡大率 `0.6 → 1`
- 不透明度 `0 → 1`

`style.css:280,290`

10連なら最後のカードは720ms後に登場を開始し、約1.07秒で全カードの登場が完了する計算になる。

ガチャ専用の抽選前ムービー、キャラ別登場ボイス、SSR確定カットインなどは、この処理には見当たらない。

### 実際の抽選結果

| `kind` | 内容 | 現行の抽選で発生 |
|---|---|---|
| `candy` | 飴 | あり |
| `new` | 新キャラ | あり |
| `stone` | 重複キャラの覚醒石 | あり |
| `awaken` | 覚醒段階表示 | 表示分岐のみ |
| 経験値用のフォールバック | 経験値表示 | 表示分岐のみ |

`src/ui/gacha-screen.js:15-26`、`src/game/gacha.js:74-94`

現行の `pull()` は重複キャラを覚醒石にする。古い表示分岐だけを見て、重複時に自動覚醒や経験値獲得が発生すると判断すると誤る。

### 演出を差し込む位置

| 位置 | 用途 |
|---|---|
| `src/ui/gacha-screen.js:140-144` | 抽選結果、旧セーブ、イベント対象の確定 |
| `src/ui/gacha-screen.js:144-145` | 保存後の登場演出開始 |
| `src/ui/gacha-screen.js:145-147` | 結果カードの段階的公開 |
| `src/ui/gacha-screen.js:150-151` | SSR判定とSEの変更 |
| `src/ui/gacha-screen.js:14-29` | カード単位の発光・NEW・重複演出 |
| `style.css:280-290` | 登場アニメーション |

使用できる値は `times`、`r.results`、`r.save`、`cur.pickup`、`cur.srPickup`、`cur.ev`、各 `charId`、`kind`、`CHARACTERS[charId].rank` など。

**抽選・保存を先に終わらせ、その確定結果を演出に渡す構造を維持するのが重要。**

---

## 1.10 現在の共通トースト

`src/ui/modal.js:12-19`

- `#n-toast` を1つだけ使用。
- `role="status"`。
- 同じ要素のテキストを更新。
- 2,200msで消える。
- 次のトーストが来ると以前のタイマーを解除。

`ui.css:605-608`

- 画面上部中央。
- `z-index: 95`。
- `pointer-events: none`。
- 0.2秒の透明度・移動トランジション。

複数の強化結果を連続して `toast()` に渡すと、先の内容が上書きされる。能力ごとの増加を個別トーストで出す方式には向いていない。

---

# 2. キャラ画像の表示方式

## 2.1 `portrait.js` の構造

`src/ui/portrait.js:46-73`

実際に画面へ置かれるのは以下の構造。

```html
<div class="portrait bust">
  <div class="pic"></div>
</div>
```

画像は `new Image()` で読み込みを確認してから、`.pic` の CSS `backgroundImage` に設定する。

```js
pic.style.backgroundImage = `url("${src}")`;
```

`src/ui/portrait.js:53-56`

したがって、画面内のキャラ絵を取得する際に `querySelector('img')` を使っても対象を取得できない。

読み込み失敗時には `.ph` に置き換え、キャラ名・レアリティまたは顔表示用の短い名前と色付き背景を表示する。

`src/ui/portrait.js:64-71`

## 2.2 切り抜き・サイズ

| モード・利用箇所 | 表示方法 | 根拠 |
|---|---|---|
| `bust` | デフォルト。背景画像を `cover` で表示 | `src/ui/portrait.js:46`、`style.css:345` |
| `face` | 顔座標に合わせて幅220%に拡大 | `src/ui/portrait.js:18-29,57-61` |
| 戦闘ユニット | 背景位置 `50% 20%` | `style.css:49` |
| ホーム | `50% 12%` | `ui.css:103` |
| 強化画面 | `50% 12%` | `ui.css:386` |
| 深層画面中央 | `50% 15%` | `ui.css:314` |
| ガチャバナー | `50% 6%` | `ui.css:532` |
| ガチャ結果 | `50% 15%` | `ui.css:696` |
| イベントボス | `50% 15%` | `ui.css:760` |

`portrait.js` 自体がサイズ別に別画像を取得する構造はない。同じJPEGを表示枠と背景位置で切り抜く。

顔座標計算には以下を使用。

```js
FACE_ZOOM = 2.2
ASPECT = 1.5
```

`src/ui/portrait.js:18-29`

キャラ別の反転設定もあり、対象では `.pic` に `scaleX(-1)` が入る。

`src/ui/portrait.js:31,62`

## 2.3 コスチューム

`src/ui/portrait.js:39-44`

画像URLの解決は `portraitSrc(unit)` に集約されている。

| 場面 | 使用する画像 |
|---|---|
| 対戦中など `unit.side` あり | `costumeImg(unit.costume, unit.charId)` |
| メニュー画面 | `costumeSource(unit.charId)` |
| コスチュームなし | `assets/chars/${unit.charId}.jpg` |

メニュー用のコスチューム取得関数は `src/main.js:73` で設定される。

```js
setCostumeSource(id => costumeOf(save, id));
```

### 演出追加時の注意

- 新規演出で通常画像のURLを直接組み立てると、着用コスチュームを無視する。
- `portrait()` または `portraitSrc()` を再利用する。
- `.pic` に直接 `transform: scale(...)` を設定すると左右反転が消える可能性がある。
- 拡大・移動は親ラッパー、左右反転は既存 `.pic` に任せる構造が安全。

JPEGは背景込みの一枚絵であり、透過人物素材や口・目の独立パーツは今回の `assets/` には見当たらない。

---

# 3. 音声システム

## 3.1 再生方式

`src/ui/audio.js` には2つのバックエンドがある。

| 方式 | 実装 | 動作 |
|---|---|---|
| Web Audio API | `webBackend()`、`src/ui/audio.js:49-91` | fetch、デコード、バッファ再生、GainNode |
| HTMLAudio | `elementBackend()`、`src/ui/audio.js:93-120` | `new Audio(src)`、`play()`、`pause()` |

`createAudio()` が `ctx` の有無に応じて選ぶ。

`src/ui/audio.js:122-126`

起動側は `window.AudioContext || window.webkitAudioContext` を参照している。

`src/main.js:59`

Web Audio側はURL単位にデコード結果のPromiseを `Map` で保持する。

`src/ui/audio.js:50-56`

同一音声の繰り返し再生で毎回取得・デコードする必要がない。

## 3.2 設定

`src/ui/audio.js:2-20,31-33`

| 項目 | 初期設定 | 内部ミックス係数 |
|---|---:|---:|
| BGM | 0.4 | 0.5 |
| SE | 0.6 | 1 |
| ボイス | 0.8 | 1.25 |
| ミュート | false | — |
| 速度 | 1 | 1または2を保存 |

保存キーは `cb-settings`。

音声APIには設定変更、消音、停止、設定取得の仕組みもある。

`src/ui/audio.js:161-171`

## 3.3 BGM・SEの一覧

### BGM

| ファイル | 用途 |
|---|---|
| `bgm-home.mp3` | ホーム |
| `bgm-battle.mp3` | 戦闘 |
| `bgm-win.wav` | 勝利 |
| `bgm-lose.wav` | 敗北・引き分け |

通常の呼び出し例。

```js
audio.playBgm('bgm-home');
audio.playBgm('bgm-battle');
audio.playBgm('bgm-win', { loop: false });
audio.stopBgm();
```

根拠は `src/ui/audio.js:128-135,155-163`、`src/main.js:451,482,497`、`src/ui/battle-screen.js:483`。

### SE

`assets/sound/` の実ファイルは以下の10種類。

| SE | 想定用途 |
|---|---|
| `se-tap` | ボタン操作 |
| `se-decide` | 決定 |
| `se-buff` | 強化 |
| `se-debuff` | 弱体 |
| `se-heal` | 回復 |
| `se-hit` | 通常攻撃 |
| `se-hit-strong` | 強攻撃 |
| `se-combo` | コンボ |
| `se-cutin` | カットイン、SSR |
| `se-faint` | 戦闘不能 |

```js
audio?.playSe('se-buff');
```

`src/ui/audio.js:141-144`

SEは名前から `assets/sound/${name}.mp3` を取得する。

## 3.4 ボイスの種類と優先順位

`src/ui/audio.js:23-29,145-153`

| cue | 優先度 |
|---|---:|
| `victory` | 7 |
| `special` | 6 |
| `faint` | 5 |
| `attack1`, `attack2` | 3 |
| `damage1`, `damage2` | 2 |
| `heal` | 1 |
| `select` | 0 |
| `home1` ～ `home10` 等、未登録cue | 0扱い |

呼び出し例。

```js
const voice = audio?.playVoice(friend, 'victory');
voice?.onEnd(() => {
  // 再生終了時の処理
});
```

取得先は次の形式。

```text
assets/voice/{friend}/{cue}.mp3
```

`src/ui/audio.js:150`

現在の使用例はホームの発話、戦闘の選択、戦闘タイムライン。

`src/main.js:303`、`src/ui/battle-screen.js:184,432`

ボイスは同時に1本だけ管理される。新しい声が同じ優先度以上なら、以前の声を停止して置き換える。ミュート時や優先度で負けた場合には `null` を返す。

### 育成ボイスを追加する場合

既存素材には `levelup`、`awaken`、`gacha` といった専用cueはない。

既存のホームボイスなどを使うことは技術的に可能だが、発話内容が育成場面に適切かは別途確認が必要。

---

## 3.5 ボイスの長さと口パク同期

### 現在取得できるもの

**終了通知は取得可能。秒数・再生位置・開始通知は公開APIに存在しない。**

`playVoice()` の戻り値は以下。

```js
return { onEnd: f => h.onEnd(f) };
```

`src/ui/audio.js:153`

| 情報 | 現在 | バックエンド内部 |
|---|---|---|
| 再生終了 | 取得可能 | `onended` / `ended` |
| 音声の総秒数 | 公開されていない | `AudioBuffer.duration` / `audio.duration` |
| 再生開始 | 公開されていない | `node.start(0)` / `playing` |
| 再生中の位置 | 公開されていない | `ctx.currentTime` / `audio.currentTime` |
| 音量波形 | 未実装 | Web Audioなら取得可能な構成に拡張できる |

関連箇所は `src/ui/audio.js:74-86,108-115,145-153`。

### 同期方法の比較

| 方法 | 実現性 | 課題 |
|---|---|---|
| 発話開始から終了まで単純に口を動かす | 比較的容易 | 現状は実際の開始時刻が分からない |
| 音声長に合わせた口パク | 実現可能 | `duration` を公開する拡張が必要 |
| 音量に応じた口の開閉 | Web Audioで可能 | 波形取得と口画像等の素材が必要 |
| 母音形状まで同期 | 現状では準備不足 | 口形素材とタイミングデータが必要 |

現状の `onEnd` は正常終了だけでなく、読み込み失敗、再生拒否、途中停止などでも呼ばれる設計になっている。

`src/ui/audio.js:37-45,72-87,106-116`

演出が永遠に待機するのを防止する点では有用だが、「正常に話し終わった」という判定にはそのまま使えない。

### 特に重要な点

画面上の人物画像はJPEG一枚である。音声の同期APIを拡張しても、口だけを自然に開閉するための画像情報は増えない。

口パクを本格的に追加するなら、先に「どの絵のどの位置にどの口形を置くか」という素材側の設計が必要になる。

---

## 3.6 iOSの自動再生制限への対応

`src/main.js:491-497`

最初の `pointerdown` を契機に `audio.unlock()` を実行する。

2回目以降も、AudioContextが停止している場合は再度解除を試みる。

### Web Audio側

`src/ui/audio.js:58-67`

- `ctx.resume()`。
- 1サンプルの無音バッファを作成。
- バッファを接続して `start(0)`。

### HTMLAudio側

`src/ui/audio.js:95-101`

- 無音WAVを生成。
- 音量0で `play()`。
- 拒否された場合は例外を握り、進行を止めない。

着信やアプリ切り替えなどで停止したAudioContextへの対応もある。

`src/ui/audio.js:58-61,85-86`

新規演出から直接 `new Audio()` を生成すると、既存の解除処理、音量、ミュート、優先順位、失敗処理を共有できないため、既存の `audio` 経由にするのが望ましい。

---

# 4. assets/ の棚卸し

以下は実ファイルの読み取り結果。サイズは10進のKB・MBを使用する。バイナリファイル自体に行番号はないため、一覧の根拠として `precache.json` と読み込み処理の行番号を併記する。

## 4.1 フォルダ別集計

| フォルダ | ファイル数 | 合計バイト | 約サイズ | 形式 |
|---|---:|---:|---:|---|
| `assets/` 直下 | 1 | 219 | 0.22 KB | TXT |
| `assets/chars/` | 25 | 2,377,415 | 2.38 MB | JPEG 24、`.gitkeep` 1 |
| `assets/icons/` | 3 | 4,788 | 4.79 KB | PNG |
| `assets/sound/` | 14 | 5,392,861 | 5.39 MB | MP3 12、WAV 2 |
| `assets/ui/` 直下 | 3 | 93,806 | 93.81 KB | PNG 2、JPEG 1 |
| `assets/ui/awaken/` | 20 | 667,617 | 667.62 KB | PNG |
| `assets/voice/` 配下 | 197 | 11,399,912 | 11.40 MB | MP3 |
| **合計** | **263** | **19,936,618** | **19.94 MB** | — |

画像一覧は `precache.json:75-125`。音声ファイルの解決は `src/ui/audio.js:129,143,150`。

### 容量の割合

| 分類 | 容量 | 全体比 |
|---|---:|---:|
| ボイス | 11.40 MB | 57.2% |
| BGM・SE | 5.39 MB | 27.0% |
| キャラJPEG | 2.38 MB | 11.9% |
| UI・アイコンほか | 0.77 MB | 3.8% |

音声が素材容量のおよそ84%を占める。

## 4.2 キャラクター画像

JPEGのSOFヘッダから全24枚の寸法を読み取った。

| 項目 | 実測結果 |
|---|---:|
| 枚数 | 24枚 |
| 幅 | 全て512px |
| 高さ | 全て768px |
| 縦横比 | 2:3 |
| 合計 | 2,377,415 B |
| 平均 | 約99.1 KB/枚 |
| 最小 | 約62.4 KB |
| 最大 | 約138.8 KB |

`precache.json:76-99`、`src/ui/portrait.js:18-19,44`

### ファイルごとの容量

全て512×768、JPEG。単位はKB。

| キャラ | SR | SSR |
|---|---:|---:|
| kazuma | 84.1 | 97.6 |
| kinpara | 75.2 | 120.4 |
| matsumura | 76.2 | 124.2 |
| nakata | 76.4 | 104.4 |
| naoto | 62.4 | 102.0 |
| ogata | 77.7 | 102.7 |
| sugai | 87.4 | 104.5 |
| usukura | 78.7 | 112.8 |
| yamaguchi | 79.9 | 99.8 |

| その他の画像 | 容量 |
|---|---:|
| `boss-w1.jpg` | 138.8 KB |
| `kinpara-sr-w1.jpg` | 85.6 KB |
| `sugai-ssr-w1.jpg` | 134.5 KB |
| `c-nakata-ssr-barista.jpg` | 112.5 KB |
| `c-ogata-ssr-jockey.jpg` | 118.5 KB |
| `c-sugai-ssr-suit.jpg` | 121.5 KB |

通常18枚、イベントキャラ2枚、ボス1枚、コスチューム3枚という構成。

### 実行時メモリの目安

512×768をRGBA相当で展開すると、1枚あたり約1.5 MiBになる。

```text
512 × 768 × 4 = 1,572,864 bytes
```

24枚を同時に展開すると単純計算で約36 MiB。実際のブラウザ内保持量は画像キャッシュやGPU側の経路で変わる。

JPEGファイルが平均約100 KBでも、画面に大量の画像レイヤーを同時に重ねる場合はメモリ負荷が増える。

## 4.3 ボイスの内訳

| フォルダ | 本数 | 合計サイズ |
|---|---:|---:|
| `boss-w1` | 8 | 392.3 KB |
| `kazuma` | 19 | 1,205.2 KB |
| `kinpara` | 19 | 1,076.0 KB |
| `kinpara-w1` | 9 | 490.1 KB |
| `matsumura` | 19 | 1,007.1 KB |
| `nakata` | 19 | 1,109.5 KB |
| `naoto` | 19 | 1,183.4 KB |
| `ogata` | 19 | 1,307.2 KB |
| `sugai` | 19 | 963.2 KB |
| `sugai-w1` | 9 | 479.7 KB |
| `usukura` | 19 | 1,137.9 KB |
| `yamaguchi` | 19 | 1,048.4 KB |
| **合計** | **197** | **11,399.9 KB** |

通常9人は各19本。イベント限定2人は各9本、ボスは8本。

通常キャラの19本は戦闘系9本と `home1` ～ `home10` の構成。

参照規則は `src/ui/audio.js:24,146-153`、ホーム発話は `src/main.js:303`。

## 4.4 ボイスの長さ

197本すべてを対象に、ID3領域を読み飛ばした上でMP3フレームを走査し、フレーム数とサンプルレートから推定した。

| 項目 | 実測に基づく目安 |
|---|---:|
| 最短 | 約0.71秒 |
| 中央値 | 約2.61秒 |
| 平均 | 約2.54秒 |
| 最長 | 約4.62秒 |
| 総再生時間 | 約501.1秒 |
| 総再生時間換算 | 約8分21秒 |
| 平均ファイル容量 | 約57.9 KB |

エンコーダーの遅延や末尾パディングを含む可能性があるため、ブラウザでデコードした実際の再生秒数とはわずかに異なり得る。

育成カットインを固定1秒などで閉じる設計にすると、既存ボイスの多くが途中で終わる、または演出後にも音声が残る可能性がある。

## 4.5 `assets/credits.txt`

| 対象 | 記載内容 | 根拠 |
|---|---|---|
| 声 | ElevenLabsで合成 | `assets/credits.txt:3` |
| 音楽・効果音 | フリー素材を使用 | `assets/credits.txt:5` |
| 勝利・敗北の曲 | ゲーム用に合成したオリジナル | `assets/credits.txt:6` |

勝敗ジングルは `scripts/make-jingles.py` 由来と記載され、音声実装側にも同趣旨のコメントがある。

`src/ui/audio.js:128-129`

### ライセンス管理上の不足

`credits.txt` の記載だけでは以下は確認できない。

- 個々のBGM・SEの配布元と作者
- 素材別のライセンス名
- 改変・再配布・商用使用の条件
- ElevenLabsの利用プランや生成時の利用条件
- キャラ画像、コスチューム画像、アイコン類の出典

公開・再配布の許諾範囲をこのファイルだけで判断することはできない。ここではリポジトリ内の記載内容のみを評価している。

---

# 5. 配信・キャッシュ戦略

## 5.1 現在の版

```js
const VERSION = '20261218p';
const SHELL = `cb-shell-${VERSION}`;
const RUNTIME = 'cb-runtime';
```

`sw.js:1-3`

2種類のキャッシュを使っている。

| キャッシュ | 用途 |
|---|---|
| `cb-shell-20261218p` | 現在の版の事前キャッシュ |
| `cb-runtime` | 利用時に取得した画像・音声・外部リソースなど |

## 5.2 事前キャッシュ

`sw.js:9-16`

インストール中に次を実行する。

1. `precache.json?v=20261218p` を取得。
2. URL一覧を取得。
3. `cache.addAll(urls)`。
4. `skipWaiting()`。

### `precache.json` の内容

| 対象 | 数量 | 根拠 |
|---|---:|---|
| `./` | 1 | `precache.json:2` |
| `src/` 以下のJS | 72 | `precache.json:3-74` |
| `assets/chars` | 25 | `precache.json:75-99` |
| `assets/icons` | 3 | `precache.json:100-102` |
| `assets/ui`、覚醒石含む | 23 | `precache.json:103-125` |
| `index.html` | 1 | `precache.json:126` |
| `manifest.webmanifest` | 1 | `precache.json:127` |
| CSS | 2 | `precache.json:128-129` |
| **合計** | **128 URL** | — |

全キャラ絵、コスチューム、イベントボス、覚醒石アイコンを含む。

**BGM・SE・ボイスは事前キャッシュに含まれていない。**

この方針は `tests/sw.test.js:20-31` でも検査対象になっている。

## 5.3 初回ダウンロード量

`precache.json` の128 URLをローカルファイルに対応付け、`./` を `index.html` として集計した。

| 内訳 | サイズ |
|---|---:|
| 画像・アイコン類 | 約3.14 MB |
| HTML・JS・CSS・manifest等 | 約0.72 MB |
| **事前キャッシュ対象の合計** | **3,865,426 B（約3.87 MB）** |
| 遅延対象の音声素材 | 約16.79 MB |

ネットワーク転送時の圧縮、ブラウザキャッシュの再利用、HTMLの重複URL、Service Worker本体、外部SDK、初期再生BGMなどは別途影響する。約3.87 MBは実測したHTTP通信量ではなく、事前キャッシュ一覧上のファイル容量の合計。

### 演出素材追加時の増加例

| 追加内容 | 初回事前キャッシュへの影響目安 |
|---|---:|
| 現在と同程度のキャラJPEGを1枚 | 約+100 KB |
| 各通常キャラ9人に1枚ずつ追加 | 約+0.9 MB |
| 現在のキャラJPEG24枚相当を追加 | 約+2.38 MB |
| 既存の平均相当のボイスを9本追加 | 現行戦略なら事前分は増えず、利用時合計約+0.52 MB |

画像追加の例は、現在の画像対象フォルダに置き、一覧を再生成する前提。

## 5.4 読み込み戦略

| 対象 | 戦略 | 根拠 |
|---|---|---|
| 入口ページ | ネットワーク優先、4秒で中断、失敗時は事前キャッシュ | `sw.js:41-57` |
| `?v=` 付きローカル資源 | SHELL優先、ヒット時は再取得なし | `sw.js:59-68,93` |
| 版なし画像・音声 | キャッシュを先に返し、裏でネットワーク更新 | `sw.js:66-75` |
| Firebase CDN、cdnjs | 指定された外部URLのみ処理 | `sw.js:82-84,93` |
| Rangeリクエスト | Service Workerの処理対象外 | `sw.js:78-80` |
| GET以外 | 処理対象外 | `sw.js:78-80` |

音声はWeb Audio側でも別途、初回再生時にfetch・デコードしてメモリキャッシュしている。

`src/ui/audio.js:49-56`

そのため同じ音声を差し替えても、実行中のページが保持するデコード済み音声と、Service Worker側のキャッシュの両方を考慮する必要がある。

## 5.5 版の印 `?v=` の仕組み

`index.html:15-16,230-308`

- CSSに `?v=20261218p`。
- `main.js` に同じ版。
- importmapで各JSの通常パスから版付きURLへ解決。
- `precache.json` に版付きJS・CSSを列挙。
- `sw.js` の `VERSION` も同期。

生成処理は `scripts/make-importmap.py:1-24`。

このスクリプトは `index.html` の `main.js` から版を取得し、importmap、precache一覧、Service Workerの版を再構築する。

画像については `assets/chars`、`assets/ui`、`assets/icons` が対象。

`scripts/make-importmap.py:17-20`

### 新しい演出モジュールを追加する際の注意

例えば `src/ui/growth-effects.js` を追加すると、JSファイルの追加だけでは配信構成が完成しない。

必要になる整合箇所は以下。

- `index.html` のimportmap
- `precache.json`
- `sw.js` の版
- `index.html` のメインJS・CSSの版

今回の分析では生成スクリプトを実行していない。

## 5.6 更新時のキャッシュ削除

`sw.js:22-32`

- 古い `cb-shell-*` を削除。
- runtimeに残っている同一オリジンの版付きURLを削除。
- `clients.claim()`。

版なしの音声・画像はruntimeに残るため、同じURLの画像を更新したときに、最初の1回は古い画像が出る可能性がある。

---

# 6. 公開制御・開発専用設定

## 6.1 変更してはいけない主要箇所

| 重要度 | 設定 | 現在値 | 場所 |
|---|---|---|---|
| 最重要 | `DEEP_READY` | `true` | `src/main.js:166-167` |
| 最重要 | `w1.start` | 2026-12-18 00:00 JST | `src/data/events.js:8` |
| 高 | イベント開催期間 | 5日 | `src/data/events.js:9` |
| 高 | 終了後交換期間 | 3日 | `src/data/events.js:9` |
| 高 | イベントお知らせ | `2026-12-18-event-w1` | `src/game/news.js:19,29` |
| 高 | 深層関連お知らせ | `deep: true` | `src/game/news.js:20,25` |
| 高 | Firebase開発・本番選択 | ホスト名判定 | `src/net/firebase-config.js:12-26` |
| 要維持 | `FRIENDS_READY` | `true` | `src/main.js:706-710,901` |

`FRIENDS_READY` は機能ゲートとして存在するが、今回確認した範囲では `DEEP_READY` と同じ開発専用扱いを示す明示的なコメントは確認できなかった。開発専用と断定せず、現状値を維持する対象とした。

## 6.2 深層解放の公開制御

`src/main.js:167`

```js
const DEEP_READY = true;
```

コメントでdevだけ `true`、mainへのマージ時には `false` に戻すと明記されている。

この値は複数箇所に影響する。

| 機能 | 使用箇所 |
|---|---|
| 深層関連のお知らせ | `src/main.js:168-169` |
| 強化画面からの深層導線 | `src/main.js:185` |
| 交換所の深層素材 | `src/main.js:189` |
| 深層関連処理のガード | `src/main.js:394` |
| 深層の塔の表示・遷移 | `src/main.js:582-583` |
| 交換所の雫を非表示 | `src/ui/event-screen.js:87,106` |
| キャラ強化の深層ボタン | `src/ui/roster-screen.js:140` |

強化画面への入口は次の条件で制御されている。

```js
onDeep: DEEP_READY ? goDeep : null
```

新しい強化結果画面で「深層解放へ」ボタンを独自に生やすと、この制御を迂回してしまう。

既存と同じく、利用可能なコールバックが渡された場合だけ表示するのが適切。

## 6.3 イベント `w1`

`src/data/events.js:8-9`

```js
start: Date.parse('2026-12-18T00:00:00+09:00')
days: 5
shopDays: 3
```

コメントでdev開催用の値と明示されている。

`phaseOf(ev, now)` の判定は `src/game/event.js:14-19`。

| 期間 | 現在の設定から計算した状態 |
|---|---|
| 2026-12-18 00:00 JST ～ 12-23 00:00未満 | 開催中 |
| 2026-12-23 00:00 JST ～ 12-26 00:00未満 | 交換期間 |
| 2026-12-26 00:00 JST以降 | 非開催 |

`start` が有限数でなければ `null` を返す。`start: null` は非開催。

この設定はホスト名に基づく自動切り替えではない。開発用の値をそのまま公開側へ取り込むと、同じ日程判定が動作する。

ガチャ演出でも、抽選直前のバナー再確認とイベントミッションの反映を残す必要がある。

`src/ui/gacha-screen.js:136-144`

## 6.4 お知らせ

`src/game/news.js:19-29`

- `2026-12-18-tower`
- `2026-12-18-deepstat`
- `2026-12-18-event-w1`

深層関連は `deep: true` で絞り込まれる。イベントのお知らせには別途、公開時のID・日付・本文・並び順の注意事項がある。

`docs/events/w1-release.md:19-24`

イベント演出の追加に合わせてお知らせの順番まで変更すると、未読判定やテストに影響する可能性がある。

## 6.5 Firebase環境

`src/net/firebase-config.js:21-26`

開発用Preview、`dev.` ホスト、`localhost`、`127.0.0.1` などに対しDEV設定を選択する。

演出はこの環境判定に依存させる必要がない。公開ゲートとFirebase接続先は別の仕組みとして維持する。

---

# 7. ADRとモジュール配置

## 7.1 ADRの内容

`docs/adr/0001-layer-dependencies.md` が確認できるADRで、2026-12-16採用。

目的は戦闘ロジックとメタゲームをDOM・通信から独立させ、Nodeでテスト可能な構造を守ること。

`docs/adr/0001-layer-dependencies.md:3-9`

依存方向は次の通り。

```text
data ← battle ← game ← net ← ui ← main.js
```

`docs/adr/0001-layer-dependencies.md:12-24`

| 層 | 責務 | 主な制約 |
|---|---|---|
| `data` | キャラ・数値定義 | 同じdata層のみ |
| `battle` | 戦闘エンジン | dataのみ。DOM・通信・直接のMath.randomは禁止 |
| `game` | 育成、セーブ、ガチャなど | data・battleを参照。DOM・通信を扱わない |
| `net` | 通信 | uiを参照しない |
| `ui` | 表示、入力、演出 | 下位層を参照可能 |
| `main.js` | 全体の接続 | 各層を参照可能 |

同じ層の中の細かい依存は縛らず、迷ったら上の層に置くという方針。

`docs/adr/0001-layer-dependencies.md:31-34`

## 7.2 演出モジュールの配置案

**最初の追加先として `src/ui/growth-effects.js` を推奨する。**

以下は将来の配置案で、ファイルは作成していない。

```text
src/
  ui/
    grow-pop.js
    growth-effects.js       育成成功時の表示、SE、終了処理
    growth-feedback.js      前後差から表示内容を決める純粋関数
    gacha-screen.js
    gacha-effects.js        抽選確定結果の登場演出
    portrait.js
    audio.js

  game/
    growth.js               現在の育成計算
    gacha.js                現在の抽選
    deep.js                 現在の深層処理
```

小規模な段階では `growth-effects.js` に表示内容の純粋関数も同居させてよい。

### 責務の分け方

| 処理 | 配置 |
|---|---|
| 経験値、能力値、覚醒後の正式な計算 | 既存 `game` |
| 強化前後から表示用の差分を作る | `ui` の純粋関数 |
| 数字のアニメーション | `ui` |
| キャラクターの拡大、発光 | `ui`、CSS |
| ボイス優先度、読み込み、再生 | `ui/audio.js` |
| ガチャの抽選 | 既存 `game/gacha.js` |
| ガチャの登場順、演出時間 | `ui` |
| グローバルな画面遷移との接続 | 必要な場合のみ `main.js` |

`game/growth.js` から `audio.js` やDOM操作を呼ぶ変更はADRに反する。

---

# 8. tests/ の構成と追加テスト案

## 8.1 現状

`package.json:5`

```json
"test": "node --test tests/*.test.js"
```

Node標準テストランナーを使用する。

`tests/` 直下は56個の `.test.js`、共通ヘルパー、`golden/` ディレクトリという構成。

`tests/golden/` には以下がある。

- `battles.json`
- `gacha.json`
- `saves.json`
- `stats.json`
- `texts.json`
- `compute.js`

## 8.2 演出変更で影響しやすいテスト

| テスト | 影響内容 | 重要度 |
|---|---|---|
| `tests/importmap.test.js:11-19` | 新しいJSがimportmapから漏れる | 最重要 |
| `tests/sw.test.js:16-31` | 版の不整合、事前キャッシュ漏れ、音声混入 | 最重要 |
| `tests/imports.test.js:1` 以降 | 層の依存違反 | 最重要 |
| `tests/audio.test.js:144-223` | Web Audio、再生失敗、優先度、終了通知 | 高 |
| `tests/timeline.test.js:3` 以降 | 演出順、ボイス待ち、時間制御 | 高 |
| `tests/golden.test.js:11-17` | 戦闘イベント、state、演出、ログなどの固定結果 | 高 |
| `tests/growth.test.js:1` 以降 | Lv、経験値、ポイント計算 | 高 |
| `tests/awaken.test.js:1` 以降 | 覚醒、覚醒素材 | 高 |
| `tests/deep.test.js:1` 以降 | 深層解放、再抽選 | 高 |
| `tests/gacha.test.js:1` 以降 | 抽選、所持品変化 | 高 |
| `tests/costume.test.js:12` 以降 | `portraitSrc` とコスチューム | 高 |
| `tests/data.test.js:90` 以降 | 顔座標、反転、顔位置 | 中 |
| `tests/icons.test.js:3,14` | アイコン、覚醒石画像パス | 中 |
| `tests/news.test.js:1` 以降 | お知らせ順、公開内容 | 中 |
| `tests/event.test.js:1` 以降 | イベント期間・報酬 | 中 |
| `tests/rules-v4-ui.test.js:3-5` | 説明文、ログ、タイムライン | 中 |

ADRにも `tests/imports.test.js` による依存方向の検査が明記されている。

`docs/adr/0001-layer-dependencies.md:24`

特に `tests/golden.test.js` は300試合の戦闘関連結果を対象にしている。育成専用のUI演出を追加するために戦闘タイムラインまで変更すると、影響範囲が広くなる。

## 8.3 DOMテストの有無

確認した `package.json` とテスト内の参照では、以下の環境は見当たらない。

- jsdom
- ブラウザ自動化テスト
- 実ブラウザのレイアウト・CSSアニメーション試験
- 主要画面を実DOMに描画して操作するテスト

一方、UIディレクトリから純粋関数を直接読み込むテストは多い。

| UI関数 | テスト |
|---|---|
| `portraitSrc` | `tests/costume.test.js:12` |
| `faceOf`, `flipOf`, `facePosition` | `tests/data.test.js:90` |
| `createAudio`, `voiceWins` | `tests/audio.test.js:3` |
| `buildTimeline`, `scheduleBeat` | `tests/timeline.test.js:3` |
| `skillSummary`, `describeSkill` | `tests/describe.test.js:3` |
| `towerSelection` | `tests/tower.test.js:3` |

新規UIモジュールは、import時に `document.createElement()` や `window` への無条件アクセスを行うと、こうしたNodeテストから読み込めなくなる可能性がある。

## 8.4 追加できる純粋関数テスト

### A. 育成差分の計算

仮のAPI。

```js
growthFeedback(charId, beforeOwn, afterOwn)
```

戻り値の例。

```js
{
  levelBefore: 12,
  levelAfter: 15,
  gainedLevels: 3,
  gainedPoints: 9,
  awakenBefore: 0,
  awakenAfter: 0,
  statChanges: [],
  reachedMaxLevel: false
}
```

テストしたいケース。

- 経験値だけ増えた。
- 1Lv上昇。
- 複数Lv上昇。
- Lv49から50。
- 既にLv50。
- ポイント増加のみで能力値は変化していない。
- 自動振りで複数能力が増加。
- リセットで能力が減少。
- 覚醒0から3。
- 覚醒4から5。
- 深層補正込みで丸め境界をまたぐ。

期待値計算の根拠は `src/game/growth.js:22-31,59-69`。

### B. 素材差分

```js
materialChanges(beforeSave, afterSave, charId)
```

- 飴の消費。
- 深層の雫の消費。
- 覚醒石の消費。
- 聖晶から覚醒石へ交換。
- 複数人分の石から聖晶を取得。
- 変化なしなら表示項目なし。

### C. 深層の結果判定

```js
deepFeedback(beforeTile, afterTile, result)
```

- 未解放から解放。
- RからSSR。
- SSRからR。
- 同一ランクで効果変更。
- `tries === 0`。
- まとめて引いて条件一致。
- まとめて引いて条件不一致。
- 最大設定回数より早く停止したときの正しい消費量。

### D. ガチャ結果の演出計画

```js
gachaPresentation(results)
```

- 飴のみ。
- 新規SR。
- 重複SSR。
- SSR複数枚。
- 新規と重複の混在。
- 1回と10回の表示遅延。
- カード表示順を保存。
- 演出をスキップしても抽選結果が変わらない。

### E. 音声同期・キャンセル

`tests/audio.test.js:144-223` の既存モック構成を参考にする。

- ミュートで `null`。
- 優先度負けで `null`。
- 音声ロード失敗時も演出終了。
- 途中で `stopVoice()`。
- 終了通知が二重に発火しない。
- 開始通知より先にスキップした場合。
- 音声長不明時のフォールバック。
- 読み込みが遅延しても古い画面に演出を出さない。

### F. 数字アニメーション

```js
interpolateValue(from, to, elapsed, duration)
```

- 開始時は元の値。
- 終了時は確定値。
- 時間超過でも確定値を超えない。
- 減少方向。
- 時間0。
- 途中スキップ。
- 連続更新時も最終表示が最新セーブと一致。

## 8.5 実機確認が必要な箇所

純粋関数テストだけでは以下の問題を捉えにくい。

- 横画面の小さなスマホでの文字切れ。
- ノッチ・セーフエリアとの干渉。
- モーダルと演出の重なり。
- 長押し中の連続アニメーション。
- 10連結果のフレーム落ち。
- iPhoneでの初回タップ音声解除。
- バックグラウンド復帰後の再生。
- 古いService Workerがある状態での更新。
- オフラインで未取得ボイスを鳴らしたとき。

これらはブラウザ・実機での確認項目として別管理する価値がある。

---

# 9. 懸念点と重要度

| 重要度 | 懸念 | 影響 | 推奨対応 |
|---|---|---|---|
| **最重要** | 開発専用フラグ・開催日時の変更 | 未公開機能や限定イベントが公開される | `DEEP_READY`、`events.start`、ニュースを演出変更から分離 |
| **最重要** | 演出完了後に抽選・保存する設計 | スキップ、画面離脱で結果や消費がずれる | 現行どおり確定・保存後に演出 |
| **最重要** | importmap・precache・版の不一致 | 更新後の白画面、モジュール取得失敗 | 新規JS追加時に生成物と版を同期 |
| **高** | Lvアップで能力上昇を表示 | 実際の能力と演出が一致しない | ポイント増加と能力増加を区別 |
| **高** | 覚醒・深層の増加量を独自計算 | 丸め、深層補正で数値がずれる | `statsOf` の前後差を使用 |
| **高** | 引き直しを常に強化成功扱い | 効果低下を見落とす | 変更、条件成立、条件不成立を区別 |
| **高** | 再描画で演出DOMが消滅 | 発光や数字の途中消失 | 再描画後の要素、または独立した演出レイヤーを利用 |
| **高** | 長押しで演出を大量生成 | 入力遅延、音の重複 | 同一要素の演出を更新・統合 |
| **高** | ボイス開始通知・長さがない | 口パクの開始がずれる | 既存音声ハンドルを後方互換で拡張 |
| **高** | 口・目の独立画像がない | 自然な表情変化が難しい | 画像パーツ・位置情報の仕様を先に決める |
| **高** | 新画像を事前キャッシュへ大量追加 | 初回ダウンロード増加 | 既存画像の再利用を優先し追加容量を計測 |
| **高** | 音声・画像の利用条件記録が不足 | 素材追加・公開時に確認できない | 出典、利用条件、生成履歴を整理 |
| **中** | 既存コスチュームの無視 | 通常絵と演出絵が食い違う | `portraitSrc()` を再利用 |
| **中** | CSS transformの競合 | 左右反転が消える | 親要素をアニメーションさせる |
| **中** | トーストの上書き | 複数結果が読み切れない | 1回の結果をまとめて表示 |
| **中** | 版なし画像・音声の古いキャッシュ | 更新直後に旧素材が出る | URLと更新方式を意識する |
| **中** | DOM自動テスト不足 | スマホでのみ発生する表示崩れ | 純粋関数テストと画面確認を組み合わせる |

### 補足：再描画とモーダルの競合

特に注意したいのが `replaceChildren()` によるDOM置換。

- `src/ui/roster-screen.js:146`
- `src/ui/grow-pop.js:179`
- `src/ui/stones-screen.js:65`
- `src/ui/gacha-screen.js:145`

古いキャラ画像や数字要素に演出を開始してから `render()` を呼ぶと、演出対象がDOMから消える。

育成成功時の大きな演出は、親画面の再描画に巻き込まれない共通レイヤーに置く方が管理しやすい。

一方、ポイント振りの数字更新は既存要素を再利用するため、対象数字に直接アニメーションを付ける方式と相性がよい。

---

# 10. 実装する場合の推奨優先順位

現在のコード構造と既存素材を前提にすると、次の順で追加するのが効率的。

| 順位 | 内容 | 主な対象 | 新規素材 |
|---:|---|---|---|
| 1 | ステータス数字の増減・発光 | `grow-pop.js:71-96` | 不要 |
| 2 | Lvアップ、経験値、獲得ポイントの結果表示 | `grow-pop.js:135-140` | 不要 |
| 3 | 覚醒段階・全能力差分・最大到達カットイン | `grow-pop.js:185-192` | 既存絵で可能 |
| 4 | 素材消費・交換結果の差分表示 | `grow-pop.js:176`、`stones-screen.js:57-59` | 不要 |
| 5 | 深層解放のマス登場・ランク別表示 | `deep-screen.js:26-29,132-137` | 既存素材で可能 |
| 6 | ガチャ結果のSSR・NEW・重複演出強化 | `gacha-screen.js:14-29,140-152` | 既存絵で可能 |
| 7 | 発話に同期するキャラ演出 | `audio.js:74-86,103-117,145-153` | 内容次第 |
| 8 | 自然な口パク・表情差分 | `portrait.js:46-73`、音声基盤 | 専用素材推奨 |

**既存のキャラ絵・覚醒石・SEだけでも、育成とガチャの視覚フィードバックを相当強化できる状態にある。** 最初の段階では、ゲーム計算・抽選・セーブ・公開条件を維持し、確定した前後差をUI層で見せることに集中するのが、影響範囲と効果のバランスがよい。