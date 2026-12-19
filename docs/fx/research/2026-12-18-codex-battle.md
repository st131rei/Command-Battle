> 2026-12-18 Codex による独立分析(dev 2746609、読むだけ)。主な数値は Claude が裏取り済み(timeline.js の時間・host.js の 30 秒・キャラ絵 512×768・GPU)。そのほかは Codex の記述のまま。

# バトル演出・現状分析レポート

**調査方法**：ソースコード、ADR、既存テストの静的な読み取り。コードの変更・テストの実行・実機計測は行っていない。以下、実装から確認できる事実と、推測・改善提案を区別して記載する。

## 総評

現状、戦闘ロジックと演出はかなり明確に分離されている。戦闘結果をイベント列にしてから、UI側で時間付きの演出手順に変換する構造になっている。

そのため、**戦闘ルールやオンライン対戦の通信内容を変更せずに、演出を大幅に強化できる余地がある。**

特に重要な発見は以下の5点。

| 項目 | 現状 |
|---|---|
| 通常攻撃6人分の演出時間 | 等速で最低約10.2秒、倍速で約5.1秒。音声待ちで延長される |
| 演出の並行性 | 攻撃と被弾は原則逐次。被弾数字・揺れ・HP更新・SEは既に同時 |
| 既存FX基盤 | `.fx-layer`、`runFx()`、`buildTimeline()` が存在する |
| 最大の同期リスク | オンラインの再生完了待ち上限が30秒。音声待ちによって超過し得る |
| 最大の描画上の懸念 | 全ユニットの再描画と強制レイアウトを演出ごとに行っている |

根拠：`src/ui/timeline.js:7-23`、`src/ui/battle-screen.js:51-52,426-443`、`src/net/host.js:7,80`

---

# 1. 戦闘ロジックが出すイベントと表示の境界

## 1.1 全体のデータフロー

```text
プレイヤーのコマンド / CPUのコマンド
              ↓
      session.js
      両者の提出・締切を管理
              ↓
      turn.js / resolveTurn()
              ↓
      commands.js
      対象補正・行動順決定
              ↓
      effects.js / traits.js / damage.js
      ダメージ・状態変化・特性・戦闘不能
              ↓
      { state, events }
              ↓
      main.js または lobby.js
              ↓
      battle-screen.js / showTurn()
              ↓
      timeline.js / buildTimeline()
              ↓
      時間付きの beats 配列
              ↓
      applyBeat() / runFx() / audio
              ↓
      DOM・CSS・音声
```

| 処理 | 根拠 |
|---|---|
| CPUのコマンド生成 | `src/battle/ai.js:6` |
| コマンドの提出・締切・ターン解決 | `src/battle/session.js:4-33` |
| 対象補正・コマンド正規化 | `src/battle/commands.js:7-32` |
| 行動順の決定 | `src/battle/commands.js:50-56` |
| ダメージ計算 | `src/battle/damage.js:3-11` |
| ターン全体の解決 | `src/battle/turn.js:141-213` |
| ローカル戦から画面への受け渡し | `src/main.js:456-465` |
| オンライン戦から画面への受け渡し | `src/ui/lobby.js:159-168,210-220` |
| イベント列から演出列への変換 | `src/ui/battle-screen.js:512-522` |
| 演出の実行 | `src/ui/battle-screen.js:426-443` |

### 設計上の重要な制約

ADRでは、`battle` 層が依存できるのは `data` 層だけと明記されている。

- DOM操作禁止
- 通信処理禁止
- `Math.random()` の直接使用禁止
- 乱数は外部から受け取る
- `net` 層から `ui` 層への依存禁止

根拠：`docs/adr/0001-layer-dependencies.md:9-22`

したがって、パーティクル生成、画面振動、演出時間、音声再生などはUI側に配置するのが既存設計に合致する。

---

## 1.2 戦闘結果の構造

`resolveTurn()` の返り値は以下。

```js
{
  state,
  events
}
```

既に勝敗が確定している場合は空のイベント列を返す。

根拠：`src/battle/turn.js:141-146,213`

### state のフィールド

| フィールド | 内容 |
|---|---|
| `turn` | ターン番号 |
| `units` | 全ユニット |
| `winner` | 勝者。未決着時は `null` |
| `lastTurn` | 任意の最終ターン指定 |
| `raid` | 強敵戦フラグ |

根拠：`src/battle/state.js:27-37`

### unit のフィールド

| 分類 | フィールド |
|---|---|
| 識別 | `id`, `side`, `charId`, `friend`, `name`, `rank`, `level` |
| 能力値 | `stats`, `hp`, `mp`, `deep` |
| 特性 | `trait`, `trait2`, `traitUsed` |
| 必殺 | `gauge`, `gaugeMax` |
| 状態変化 | `mods`, `dots`, `healBlock`, `caffeine` |
| 防御 | `guarding`, `countering`, `guardMult`, `guardWide` |
| 生存 | `alive` |
| 見た目 | `costume`（任意） |

根拠：`src/battle/state.js:8-22`

`charId` から技の定義を引けるため、演出に必要な技情報の一部はイベントへの追加なしで取得できる。

根拠：`src/battle/state.js:43-49`

---

## 1.3 イベント全種類・フィールド一覧

全イベントに共通して `type` が存在する。以下の表では `type` を省略し、`?` は条件付きフィールドを表す。

### A. 行動・攻撃・防御

| type | フィールド | 意味 | 根拠 |
|---|---|---|---|
| `action` | `actor, skillIndex, name, mp` | 技の発動 | `src/battle/turn.js:51` |
| `retarget` | `actor, from, to` | 対象の変更 | `src/battle/turn.js:47` |
| `damage` | `actor, target, amount, crit, hp` | ダメージと被弾後HP | `src/battle/effects.js:37` |
| `miss` | `actor, target` | 攻撃失敗 | `src/battle/effects.js:124,133` |
| `cover` | `guard, for` | かばう | `src/battle/effects.js:65,74` |
| `counter` | `unit, target` | 反撃開始 | `src/battle/effects.js:90` |
| `stance` | `unit, stance` | 防御・反撃構え | `src/battle/effects.js:139-143` |
| `faint` | `unit` | 戦闘不能 | `src/battle/effects.js:23` |

`stance` は `guard` または `counter`。

重要なのは、`damage` に既に攻撃者・実際の対象・ダメージ量・会心・結果HPがそろっていること。

一方、`action` 単独では対象が分からない。

### B. 回復・能力変化・状態異常

| type | フィールド | 意味 | 根拠 |
|---|---|---|---|
| `heal` | `unit, amount, hp` | HP回復 | `src/battle/effects.js:108` |
| `healBlocked` | `unit` | 回復無効 | `src/battle/effects.js:105` |
| `mod` | `unit, stat, mult, turns` | 能力強化・弱体 | `src/battle/effects.js:96` |
| `status` | `unit, status, turns, dots?` | 継続ダメージ・回復禁止付与 | `src/battle/effects.js:83,156` |
| `dot` | `unit, kind, amount, hp, dots` | 継続ダメージ発生 | `src/battle/effects.js:208` |
| `cure` | `unit` | 継続ダメージ解除 | `src/battle/effects.js:173` |
| `soften` | `unit, dots` | 継続ダメージ軽減 | `src/battle/effects.js:178` |
| `extend` | `unit, dots` | 継続ダメージ延長 | `src/battle/effects.js:168` |
| `noEffect` | `actor` | 効果対象なし | `src/battle/effects.js:160` |
| `caffeine` | `unit, count, addicted?` | カフェイン蓄積・中毒 | `src/battle/turn.js:73-78` |

継続ダメージの内部構造は以下。

```js
{
  kind,
  dmg,
  turns,
  from
}
```

根拠：`src/battle/effects.js:82,100`

現在UIが識別する継続ダメージは `poison`, `bruise`, `shock`, `devour`, `burn` の5種類。

根拠：`src/ui/timeline.js:27,41-48`

### C. MP・ゲージ・連携

| type | フィールド | 意味 | 根拠 |
|---|---|---|---|
| `gauge` | `unit, value` | 必殺ゲージ更新 | `src/battle/effects.js:14`、`src/battle/turn.js:54` |
| `mp` | `unit, mp, gain?` | MP更新 | `src/battle/effects.js:151,234` |
| `combo` | `side, count` | 連携成立 | `src/battle/turn.js:105` |
| `comboBonus` | `unit, text` | 連携ボーナス | `src/battle/turn.js:109` |

`mp.gain === true` は技による回復で、ターン終了時の自然回復と区別されている。

### D. 特性

`trait` は種類に応じて追加フィールドが変わる。

| trait | フィールド | 根拠 |
|---|---|---|
| `reviveOnce` | `unit, trait, hp` | `src/battle/traits.js:10` |
| `poisonImmune` | `unit, trait` | `src/battle/traits.js:17` |
| `counterChance` | `unit, trait` | `src/battle/traits.js:25` |
| `holyLight` | `unit, trait` | `src/battle/turn.js:63` |
| `small` | `unit, trait` | `src/battle/turn.js:173,194` |
| `anchor` | `unit, trait` | `src/battle/turn.js:188` |
| `transfer` | `unit, trait, removed, mods, healBlock` | `src/battle/turn.js:90-91` |
| `mpRegen` | `unit, trait` | `src/battle/effects.js:233` |

共通生成処理は `src/battle/traits.js:3,30`。

`transfer.removed` は文字列 `healBlock` または `{ stat, mult }`。

### E. 終盤・決着

| type | フィールド | 意味 | 根拠 |
|---|---|---|---|
| `late` | `mult, first?, last?` | サドンデス・最終ターン | `src/battle/turn.js:117-122` |
| `judge` | `by, winner, a, b` | 撃破数・残HPによる判定 | `src/battle/turn.js:22-30,208` |
| `timeUp` | なし | 強敵戦時間切れ | `src/battle/turn.js:202` |
| `end` | `winner` | 戦闘終了 | `src/battle/turn.js:19,204,210` |

`judge.by` は `down`, `hp`, `draw`。表示時には自分の陣営に応じて `a`, `b` を入れ替える。

根拠：`src/ui/timeline.js:239-243`

**合計27種類のイベントtype** が戦闘ロジックから生成される。

---

## 1.4 ログと表示の境界

戦闘ロジックは基本的に構造化イベントを生成し、日本語の具体的な表示文はUI側で生成する。

| 関数 | 役割 |
|---|---|
| `formatEvent()` | 単一イベントをログ行へ変換 |
| `formatGroup()` | 複数対象のイベントをまとめたログ行へ変換 |
| `lateTitle()` | 終盤告知タイトル |
| `judgeText()` | 判定結果の文言 |

根拠：`src/ui/log.js:9-45`

`buildTimeline()` が生成するbeatは概ね以下の形。

```js
{
  ms,
  line,
  history,
  fx,
  patch,
  voice,
  se,
  waitVoice,
  head
}
```

| フィールド | 用途 |
|---|---|
| `ms` | 基本再生時間 |
| `line` | 画面に出すログ |
| `history` | 履歴用の複数ログ。任意 |
| `fx` | 視覚効果の配列 |
| `patch` | 表示用ユニットの状態差分 |
| `voice` | `{ friend, cue }` |
| `se` | 効果音名 |
| `waitVoice` | 音声終了まで待つか |
| `head` | タップスキップ時の行動境界。任意 |

根拠：`src/ui/timeline.js:60-110`

UIは戦闘開始前の状態を複製し、beatごとに `patch` を適用する。全演出が終了すると最終的な `resolved.state` に置き換える。

根拠：`src/ui/battle-screen.js:426-450,512-522`

この構造により、戦闘計算自体は演出開始前に完了している。

---

# 2. timeline.js の再生の仕組み

## 2.1 基本は逐次再生

再生処理は以下の繰り返し。

```text
beats.shift()
    ↓
applyBeat()
    ├─ ログ更新
    ├─ 状態差分の反映
    ├─ 全ユニット描画
    ├─ FX実行
    ├─ ボイス再生
    └─ SE再生
    ↓
scheduleBeat()
    ↓
次の step()
```

根拠：`src/ui/battle-screen.js:426-443`

beat同士は逐次進行する。

一方、同一beatの中ではFX・音声・状態変更が同時に開始される。CSSアニメーションの終了を個別に待つ処理はない。

`async/await` による再生ループは使われておらず、`setTimeout` と音声終了コールバックで次のbeatへ進む。

根拠：`src/ui/timeline.js:15-24`

---

## 2.2 演出時間定数の一覧

### BEAT_MS

| 定数 | 等速 | 倍速 | 用途 |
|---|---:|---:|---|
| `lunge` | 800ms | 400ms | 通常技・踏み込み |
| `cutin` | 1,500ms | 750ms | 必殺・連携 |
| `hit` | 900ms | 450ms | 被弾・回復・復活 |
| `faint` | 600ms | 300ms | 戦闘不能 |
| `info` | 700ms | 350ms | 状態変化・各種通知 |
| `end` | 800ms | 400ms | 勝敗確定 |
| `banner` | 1,800ms | 900ms | 終盤・判定・時間切れ |

根拠：`src/ui/timeline.js:7,80-87`

### その他の関連時間

| 項目 | 時間 | 根拠 |
|---|---:|---|
| ボイス待ち上限 | 6,000ms/beat | `src/ui/timeline.js:9` |
| 数字DOMの削除 | 1,200ms | `src/ui/battle-screen.js:386` |
| オーラ最低表示時間 | 400ms | `src/ui/battle-screen.js:409-411` |
| オーラ各線の遅延 | 0・90・180ms | `src/ui/battle-screen.js:408` |
| 状態アイコン切り替え | 2,000ms | `src/ui/battle-screen.js:141-144` |
| オンラインready待ち上限 | 30,000ms | `src/net/host.js:7,80` |

---

## 2.3 イベント別の再生時間

以下は音声待ちによる延長を含まない等速時の値。

| イベント | 時間 | 備考 |
|---|---:|---|
| `action` 通常 | 800ms | 攻撃ボイス |
| `action` 必殺 | 1,500ms | カットイン・必殺ボイス |
| `damage` | 900ms | 揺れ・数字・HP更新 |
| `dot` | 900ms | 揺れ・継続ダメージ数字 |
| `heal` | 900ms | 回復数字・HP更新 |
| `cure`, `soften`, `extend` | 700ms | オーラ |
| `caffeine` | 700ms | 状態更新 |
| `faint` | 600ms | 戦闘不能ボイス |
| `trait` 復活 | 900ms | 復活・回復数字 |
| `trait` その他 | 700ms | 特性通知 |
| `mod`, `status` | 700ms | 強化・弱体オーラ |
| `gauge` | 0ms | 状態更新のみ |
| `mp` 自然回復 | 0ms | 状態更新のみ |
| `mp` 技による回復 | 700ms | ログ・回復SE |
| `combo` | 独立beatなし | 次の必殺を連携表示に変更 |
| `comboBonus` | 700ms | 連携SE |
| `healBlocked`, `noEffect` | 700ms | ログ |
| `counter` | 700ms | 踏み込み・攻撃ボイス |
| `miss`, `cover`, `stance` | 700ms | ログ |
| `late`, `judge`, `timeUp` | 1,800ms | バナー |
| `end` | 800ms | 勝利ボイス |
| `retarget` | 独立beatなし | 表示されない |

根拠：`src/ui/timeline.js:128-251`

---

## 2.4 音声待ちの仕組み

`scheduleBeat()` は次の2条件がそろうまで待つ。

1. beatの基本時間が経過した。
2. 待機対象の音声が終了した。

音声終了が来ない場合にも、beat開始から6秒で次へ進む。

概算式は以下。

```text
音声待ちあり
  再生時間 ≒ min(6000, max(基本時間, 音声終了までの時間))

音声待ちなし
  再生時間 ≒ 基本時間
```

実際にはタイマーの実行遅延やDOM処理時間も加わる。

根拠：`src/ui/timeline.js:8-24`

### 倍速時の違い

| ボイス | 等速 | 倍速 |
|---|---|---|
| `attack1`, `attack2` | 待つ | 待たない |
| `special` | 待つ | 待つ |
| `faint` | 待つ | 待つ |
| `victory` | 待つ | 待つ |

根拠：`src/ui/timeline.js:10-11,86`

倍速でも音声自体の再生速度を2倍にする処理は確認できない。

また、再生途中に速度ボタンを変更しても、既に生成済みの `beats` を再計算していない。基本的に次回のタイムライン生成から反映される。

根拠：`src/ui/battle-screen.js:240,518`、`src/ui/audio.js:69-85,103-117`

---

## 2.5 複数対象の同時再生

既に全体攻撃・全体回復などの同時表示が実装されている。

対象イベントは以下の6種類。

```js
damage
heal
cure
soften
mod
status
```

根拠：`src/ui/timeline.js:257-262`

まとめる条件は以下。

- 同じイベント種類。
- 異なる対象。
- `damage` は同じ攻撃者。
- `mod` は同じ能力かつ同じ強化・弱体方向。
- `status` は同じ状態異常種類。

途中にある以下のイベントは、条件を満たすグループの後ろへ回せる。

```js
faint
gauge
trait
retarget
```

根拠：`src/ui/timeline.js:257-284`

### 例

```text
元イベント
  damage B0
  faint B0
  gauge A0
  damage B1
  damage B2

表示
  3人同時に被弾
  B0の戦闘不能
  A0のゲージ更新
```

全体攻撃3人分でも被弾時間は900ms。音声は出さず、SEはグループにつき1回。

画面ログはまとめるが、履歴では各対象の行を残す。

根拠：`src/ui/timeline.js:92-112`、`tests/timeline.test.js:193-220`

これは今後の並行演出を拡張する際の有力な土台になる。

---

## 2.6 スキップ・中断・画面破棄

| 操作 | 処理内容 | 根拠 |
|---|---|---|
| 行動スキップ | タイマー取消、ボイス停止、FX削除、次の `head` まで無演出で差分適用 | `src/ui/battle-screen.js:487-503` |
| 次ターンが先に到着 | 前の再生を `finishPlayback()` で完了 | `src/ui/battle-screen.js:512-515` |
| 通常再生終了 | 残りログ保存、FX削除、最終state反映、完了通知 | `src/ui/battle-screen.js:445-460` |
| 降参など | タイマー取消、残りログ保存、ボイス停止、結果表示 | `src/ui/battle-screen.js:524-539` |
| 画面破棄 | 音声停止、アイコンinterval解除、beat取消、イベント解除、DOM削除 | `src/ui/battle-screen.js:544` |
| ローカル戦退出 | メインループ解除後に画面破棄 | `src/main.js:482` |
| オンライン戦退出 | `screen.destroy()` | `src/ui/lobby.js:52` |

スキップ単位はイベント1個ではなく、キャラクターの行動単位。

`head` は行動開始、事前の特性・連携通知、ターン末の継続ダメージ開始、判定・決着などに付く。

根拠：`src/ui/timeline.js:67-70,121-125`、`tests/timeline.test.js:297`

オンライン対戦は `canSkip: false` でタップスキップが禁止されている。

根拠：`src/ui/lobby.js:130-135`

明示的な一時停止・再開用APIは、現在の画面公開APIには存在しない。

根拠：`src/ui/battle-screen.js:511-545`

---

## 2.7 典型的な1ターンの所要時間

### ケースA：6人全員が通常単体攻撃

前提は以下。

- 味方3人、敵3人。
- 全員が1回ずつ通常攻撃。
- 全攻撃命中。
- 戦闘不能、反撃、状態異常、追加行動なし。
- 攻撃ボイスは800ms以内、または音声なし。
- コマンド選択時間・通信時間を除外。

```text
1人分
  踏み込み   800ms
  被弾       900ms
  合計     1,700ms

6人分
  1,700 × 6 = 10,200ms
```

| 速度 | 基準時間 |
|---|---:|
| ×1 | **10.2秒** |
| ×2 | **5.1秒** |

根拠：`src/ui/timeline.js:7,130-155`、`tests/timeline.test.js:15-34`

### ケースB：通常攻撃5回＋必殺1回

```text
通常攻撃  1.7秒 × 5 = 8.5秒
必殺技    1.5秒 + 0.9秒 = 2.4秒
合計                       10.9秒
```

等速10.9秒、倍速5.45秒が音声待ちを除く基準時間。

### ケースC：通常攻撃6回＋追加イベント

| 追加内容 | 加算時間 |
|---|---:|
| 強化・弱体通知2回 | 1.4秒 |
| 継続ダメージ2回 | 1.8秒 |
| 戦闘不能1回 | 0.6秒 |
| 反撃1回＋命中 | 1.6秒 |
| 合計追加 | 5.4秒 |

**基準合計15.6秒。**

根拠：`src/ui/timeline.js:157-187,200-207,230-233`

### 音声待ちを含む場合の推測

以下は実測値ではなく、仮定した音声時間による計算。

| 攻撃ボイスの終了時間 | 通常攻撃6回の等速所要時間 |
|---|---:|
| 0.8秒以内 | 10.2秒 |
| 1.2秒 | 12.6秒 |
| 1.5秒 | 14.4秒 |
| 2.0秒 | 17.4秒 |
| すべて6秒上限到達 | 41.4秒 |

最後のケースでは、オンラインの30秒ready待ち上限を11.4秒超える。

根拠：`src/ui/timeline.js:9-23`、`src/net/host.js:7,80`

---

# 3. 並行再生できる箇所と制約

## 3.1 現在の攻撃演出

通常攻撃1回の概念図。

```text
時間         0       0.5   0.8     1.25    1.7   1.8秒
             │        │     │        │       │     │
踏み込み     ██████████
攻撃ボイス   ███████████████……
待ち時間     ────────────────
被弾                        █████████
HP変化                      █████████
ダメージ数字                ████████████████████
次の行動                                     ▲
```

踏み込みCSSは500msで終了するが、通常攻撃beatは800msある。

被弾側は以下が既に同時に開始される。

- HP数値更新
- HPバー変化
- カードの揺れ
- 明度フラッシュ
- ダメージ数字表示
- 被弾SE

根拠：`style.css:63,125-137`、`src/ui/battle-screen.js:426-434`

改善余地が最も大きいのは、**踏み込み開始から被弾開始までの時間**。

---

## 3.2 並行化の優先順位

| 優先度 | 提案 | 難易度 | 期待効果 |
|---|---|---|---|
| 高 | 踏み込み途中で被弾を開始 | 中 | テンポ・打撃感の改善 |
| 高 | 攻撃ボイスと被弾を重ねる | 中 | 音声待ちによる間延び削減 |
| 高 | 数字・HP・ヒットエフェクトを同一着弾時刻に統一 | 低 | 視覚的一体感 |
| 高 | 連続する0ms更新の一括描画 | 低 | 描画負荷軽減 |
| 中 | 必殺カットイン終盤から着弾演出を開始 | 中 | 必殺技の迫力 |
| 中 | 状態付与を被弾演出の後半に重ねる | 中 | 追加効果のテンポ改善 |
| 中 | 戦闘不能演出と最後の数字の余韻を重ねる | 中 | 撃破時の一体感 |
| 低 | 複数キャラの独立した行動を同時再生 | 高 | 短縮可能だが因果関係が分かりにくい |

根拠となる現行処理：`src/ui/timeline.js:130-220`、`src/ui/battle-screen.js:369-443`

---

## 3.3 推奨する通常攻撃タイムライン

以下は改善提案。現行仕様の時間ではない。

```text
時間          0    150   300   450   600   750   900  1050ms
              │     │     │     │     │     │     │     │
踏み込み      █████████████████
ボイス        █████████████████████████████……
斬撃・弾道          ███████
着弾SE                    ▲
ヒット光                  █████
被弾揺れ                  ███████████████
HPゲージ                  ███████████████
ダメージ数字              ███████████████████████████
次の行動                                                ▲
```

推奨値の例。

| 処理 | 開始 | 終了目安 |
|---|---:|---:|
| 踏み込み | 0ms | 500ms |
| ボイス | 0ms | 音声依存 |
| 斬撃・飛翔 | 150ms | 300ms |
| 着弾・SE | 300ms | ― |
| 揺れ | 300ms | 750ms |
| HPバー | 300ms | 750ms |
| 数字 | 300ms | 1,300ms |
| 次の行動開始 | 1,050ms | ― |

この設計で音声による追加待ちがなければ、

```text
現状     1.70秒 × 6 = 10.2秒
提案例   1.05秒 × 6 =  6.3秒
短縮                   3.9秒
```

**約38%の短縮余地**がある。

ただし、現在の×1の音声待ちをそのまま維持すると、この短縮幅は保証できない。

根拠：`src/ui/timeline.js:10-23,86`、`tests/timeline.test.js:221-277`

### 音声仕様を維持したまま改善する案

攻撃ボイスの待機条件を、被弾前から行動終了時に移す。

```text
現在
  攻撃開始 → 声の終了待ち → 被弾 → 次行動

提案
  攻撃開始 → 着弾・被弾
       └─── ボイス再生 ───┘
                   ↓
             両方の終了を確認
                   ↓
                 次行動
```

これなら攻撃者の声を最後まで聞かせながら、被弾部分を重ねられる。

ただし、既存のbeat単位の音声待ち契約を変更するため、テスト仕様の検討が必要。

---

## 3.4 比較的安全に並行化できる箇所

### ① HPゲージとダメージ数字

既に同時実行されている。

現状の `patch` 更新と `runFx()` の順を利用し、さらにヒット光、火花、衝撃波などを追加できる。

根拠：`src/ui/battle-screen.js:426-434`

### ② 全体攻撃

既存の `pushGroup()` を利用できる。

3人のカード座標を先にまとめて取得し、同一フレームで各対象にFXを配置する方式が適している。

根拠：`src/ui/timeline.js:93-112`

### ③ 0msのゲージ・MP更新

現在は0msでも独立したbeatとして扱われる。

```js
beats.push({
  ms: 0,
  line: null,
  fx: [],
  patch: [...]
});
```

根拠：`src/ui/timeline.js:208-214`

連続する0msの差分を順番どおり適用し、描画回数だけをまとめる改善が可能。

イベントやbeatのデータ構造を維持すれば、ゴールデンテストへの影響も抑えやすい。

### ④ 数字の退場と次の行動

現在も数字のアニメーションは1秒、被弾beatは900msなので、100msほど重なる設計。

根拠：`style.css:133-137`、`src/ui/timeline.js:7`

数字を次の行動の開始まで残す方式は、既存の方向性と整合する。

---

## 3.5 重ねてはいけない処理・慎重に扱う処理

| 処理 | 理由 | 根拠 |
|---|---|---|
| 戦闘計算の並列化 | 行動順、乱数、途中の生死判定に影響する | `src/battle/commands.js:50-56`、`src/battle/turn.js:141-213` |
| 同一対象の連続ダメージの一括化 | HPの途中経過・複数回攻撃の意味が失われる | `src/ui/timeline.js:269-275` |
| かばう前の対象への着弾 | 実際の被弾者と表示が異なる | `src/battle/effects.js:65-74` |
| 戦闘不能と復活の順序変更 | `alive` と `hp` の表示が逆転する | `src/ui/timeline.js:183-198` |
| 反撃と元攻撃の無条件同時化 | 攻撃と反応の因果関係が失われる | `src/battle/effects.js:90` |
| ログの非同期追加 | 見た目の終了順で履歴が変化する | `src/ui/battle-screen.js:426-428` |
| 再生完了通知の早期送信 | オンラインの次ターン開始に影響する | `src/ui/lobby.js:168,220` |
| 演出用乱数に戦闘rngを使用 | その後の戦闘結果が変化し得る | `src/battle/rng.js:2-13`、`docs/adr/0001-layer-dependencies.md:19` |

**提案**：並行化してよいのは視覚効果の時間軸。状態差分、ログ、戦闘結果の適用順序は現在の順序を維持する。

---

## 3.6 オンライン対戦の同期制約

オンラインではホストとゲストが、それぞれ結果を再生し終えたタイミングでreadyを通知する。

```text
ホストが戦闘結果を生成
          ↓
    両端末で再生開始
       ↙       ↘
  ホスト完了   ゲスト完了
       ↘       ↙
        ready両者
             ↓
      次ターンのタイマー
```

根拠：`src/ui/lobby.js:168,220`、`src/net/host.js:35-38`

ただし、結果送信から30秒経過すると、readyがそろわなくても次ターンのタイマーが開始される。

根拠：`src/net/host.js:7,80`、`tests/host.test.js:84-112`

このため、現在の同期はフレーム単位の完全同期ではなく、再生完了を基準にしたターン境界の同期と解釈できる。

### 推測される問題

片方の端末で音声取得が遅れ、演出が30秒以上続いた場合、そのプレイヤーがまだ前ターンを見ている間に次の入力時間が消費される可能性がある。

また、現在の `setRemaining()` は `pick` または `wait` 中だけ残り時間を表示する。

根拠：`src/ui/battle-screen.js:542`

したがって、演出の豪華さを増す場合にも、オンラインでの総再生時間には上限管理を設けたい。

---

## 3.7 テストが固定しているもの

特に注意すべきテストは以下。

| テスト | 固定内容 |
|---|---|
| `tests/timeline.test.js:11-34` | 時間定数、通常攻撃、ボイス、倍速 |
| `tests/timeline.test.js:38-65` | 会心、必殺、連携のFX・SE |
| `tests/timeline.test.js:65-115` | 戦闘不能、復活、継続ダメージ、強化、MP |
| `tests/timeline.test.js:126-154` | 反撃、かばう、0ms更新、入力stateの不変性 |
| `tests/timeline.test.js:187-220` | 被弾ボイスなし、全体同時表示、同じ対象への複数回を分離 |
| `tests/timeline.test.js:221-277` | 音声待ち条件、上限、キャンセル |
| `tests/timeline.test.js:287-297` | 勝利ボイス対象、スキップ境界 |
| `tests/host.test.js:44-112` | 結果送信、ready、30秒待ち上限 |
| `tests/golden.test.js:11` | 300試合分の戦闘出力 |

### ゴールデンテストの影響が大きい

ゴールデンテストの計算では以下がまとめてハッシュ化される。

```js
{
  cmds,
  events,
  state,
  beats,
  log
}
```

根拠：`tests/golden/compute.js:70-84`

したがって、以下の変更は戦闘ルールが同じでもゴールデン値を変える可能性が高い。

- `BEAT_MS` の変更
- 新しいFX情報のbeatへの追加
- イベントへのフィールド追加
- beatの統合や分割
- `voice`、`se`、`waitVoice` の変更
- ログ文章の変更

一方、同じbeatを受け取って `runFx()` 内部で生成する装飾を増やす変更は、このハッシュの対象外。

最初の演出強化ではここから着手するのが安全。

---

# 4. 今ある演出の棚卸し

## 4.1 CSS keyframes一覧

### バトル関連

| keyframes | 内容 | 時間 | 根拠 |
|---|---|---:|---|
| `pulse` | 発光・影の点滅 | 適用先依存 | `style.css:73` |
| `pop` | 拡大・フェードイン | 適用先依存 | `style.css:84` |
| `lunge-up` | 味方の踏み込み | 500ms | `style.css:125-127` |
| `lunge-down` | 敵の踏み込み | 500ms | `style.css:126-128` |
| `shake` | 左右揺れ・明度上昇 | 450ms | `style.css:129-130` |
| `revive` | 高明度・拡大から復帰 | 700ms | `style.css:131-132` |
| `dmg` | 数字の出現・浮上・消失 | 1,000ms | `style.css:133-137` |
| `ci-band` | 斜めカットインの横移動 | `--ci-ms` | `style.css:139-150` |
| `ci-bg` | カットイン背景の退場 | `--ci-ms` | `style.css:139-151` |
| `bn-in` | 中央バナーの拡縮・消失 | `--bn-ms` | `style.css:434` |
| `ic-page` | 状態アイコンのページ切替 | 2秒周期 | `style.css:440`、`src/ui/battle-screen.js:141-144` |
| `au-up` | 強化用の上昇線 | `--au-ms` | `style.css:464,466` |
| `au-down` | 弱体用の下降線 | `--au-ms` | `style.css:465,467` |
| `au-fade` | オーラの透明度変化 | `--au-ms` | `style.css:461-462,468` |

### その他のkeyframes

| keyframes | 根拠 |
|---|---|
| `gacha-in` | `style.css:290` |
| `n-fade` | `ui.css:85` |
| `n-pop` | `ui.css:86` |
| `n-glow` | `ui.css:611` |

対象CSS全体で確認できたkeyframesは計18種類。

`ui.css` にはバトル画面の補正も存在する。ヒーロー名の表示、ボタンの最小高さ、上部UIの位置など。

根拠：`ui.css:680-683`

---

## 4.2 現在の視覚効果

| 演出 | 実装状況 | 根拠 |
|---|---|---|
| 通常攻撃の踏み込み | あり | `src/ui/battle-screen.js:372-376` |
| 攻撃者の立ち絵切替 | あり | `src/ui/battle-screen.js:374,391` |
| 被弾カード揺れ | あり | `src/ui/battle-screen.js:378` |
| 被弾カードフラッシュ | あり。`brightness(2.2)` | `style.css:130` |
| ダメージ数字 | あり | `src/ui/battle-screen.js:381-386` |
| 会心数字 | あり。`crit` クラス | `src/ui/timeline.js:152` |
| 回復数字 | あり。`+` 表示 | `src/ui/battle-screen.js:383` |
| 継続ダメージ数字 | あり。`poison` 表示 | `src/ui/timeline.js:157-162` |
| HP・MPバー変化 | あり。幅のtransition | `style.css:63` |
| 戦闘不能 | あり。薄く・灰色・沈み込み | `style.css:74` |
| 復活 | あり。明度・拡大 | `style.css:131-132` |
| 必殺カットイン | あり | `src/ui/battle-screen.js:389-403` |
| 連携カットイン | あり。専用配色 | `style.css:142` |
| 敵側カットインの色変更 | あり | `style.css:143` |
| 強化・弱体のオーラ | あり | `src/ui/battle-screen.js:406-411` |
| サドンデス・判定バナー | あり | `src/ui/battle-screen.js:414-419` |

### 現行のFX体系で確認できない演出

- 攻撃者から対象まで飛ぶ弾・斬撃。
- 技ごとに異なる攻撃軌跡。
- 火花・破片・粒子の散布。
- 着弾地点の衝撃波。
- 画面全体のカメラシェイク。
- 画面全体の白フラッシュ。
- 会心専用のヒットストップ。
- 回避時のカード移動。
- 防御時の盾・バリア。
- かばう時のキャラクター移動。
- 継続ダメージ種類ごとの専用着弾FX。

判断根拠：現在の `runFx()` の分岐全体 `src/ui/battle-screen.js:369-424`、FXの生成箇所 `src/ui/timeline.js:128-249`。

特に `miss`, `cover`, `stance` は現在 `info` beatが生成されるだけで、専用FXを持たない。

根拠：`src/ui/timeline.js:248-249`

追加演出の費用対効果が高い箇所と考える。

---

## 4.3 ボイス・効果音の仕組み

### 音声バックエンド

Web AudioとHTMLAudioの両方に対応している。

| 環境 | 処理 |
|---|---|
| `AudioContext` 利用可能 | Web Audio API |
| `AudioContext` が提供されない場合 | `new Audio()` を使うHTMLAudio方式 |

根拠：`src/main.js:59`、`src/ui/audio.js:48-53,93-123`

Web Audio側は、URLごとに音声取得・デコードのPromiseをキャッシュする。

```text
音声URL
   ↓
load()
   ↓
decodeAudioData()
   ↓
キャッシュ
   ↓
再生
```

根拠：`src/ui/audio.js:49-75`

### 同時発音数

| 種類 | アプリ側の同時発音管理 |
|---|---|
| BGM | 基本1系統 |
| ボイス | 1系統、優先度制御あり |
| SE | 明示的な同時発音数上限なし |

根拠：`src/ui/audio.js:122-163`

SEは `playSe()` ごとにバックエンドの `play()` を呼ぶ。アプリ側に固定チャンネル数や発音数制限は確認できない。ブラウザ・端末側の実際の上限は未計測。

### ボイス優先度

| cue | 優先度 |
|---|---:|
| `victory` | 7 |
| `special` | 6 |
| `faint` | 5 |
| `attack1`, `attack2` | 3 |
| `damage1`, `damage2` | 2 |
| `heal` | 1 |
| `select` | 0 |

根拠：`src/ui/audio.js:24-28`

同じ優先度以上の新しいボイスが来ると、現在のボイスを停止して再生する。

低優先度の場合は再生要求が棄却される。

根拠：`src/ui/audio.js:146-153`

現在のタイムラインでは、基本的に攻撃側だけが攻撃時に話す。被弾側は話さない。

根拠：`src/ui/timeline.js:141-155`、`tests/timeline.test.js:187`

### バトル中の主なSE

| SE | 用途 |
|---|---|
| `se-hit` | 通常被弾 |
| `se-hit-strong` | 会心・必殺被弾 |
| `se-cutin` | 必殺・終盤・判定 |
| `se-combo` | 連携 |
| `se-heal` | 回復・解除・復活 |
| `se-buff` | 強化 |
| `se-debuff` | 弱体・継続ダメージ |
| `se-faint` | 戦闘不能 |

根拠：`src/ui/timeline.js:105-106,133-216,234-246`

### 音声遅延に関する推測

初回再生時はネットワーク取得とデコードが必要になり得るので、着弾と効果音の開始がずれる可能性がある。

特に以下が懸念される。

- 初回の必殺技。
- キャラクター固有ボイス。
- 低速回線。
- HTMLAudioへのフォールバック環境。
- 多数の異なるSEを新たに追加した場合。

根拠：`src/ui/audio.js:49-75,103-117`

実際の遅延が何msかは、今回の静的調査からは判断できない。

---

# 5. パフォーマンス上の懸念

以下の重要度は、スマホ横画面・低性能端末を想定した静的分析による推測。実機でボトルネックが確認されたわけではない。

## 5.1 DOMの再構築

### 現状

バトル画面全体を毎ターン `innerHTML` で再生成する構造ではない。

最初にルートを初期化し、カードなどを保持して使い回している。

根拠：`src/ui/battle-screen.js:32-52,91-119`

ただし、以下の更新が存在する。

| 箇所 | 処理 | 想定頻度 |
|---|---|---|
| `src/ui/battle-screen.js:32` | `root.replaceChildren()` | マウント時 |
| `src/ui/battle-screen.js:98-104` | 全ユニットのHP・MP・ゲージ更新 | 毎beat |
| `src/ui/battle-screen.js:108-119` | 選択表示・クラス更新 | 毎beat |
| `src/ui/battle-screen.js:132` | 状態アイコン再生成 | 表示内容の変更時 |
| `src/ui/battle-screen.js:149-153` | ヒーロー立ち絵・名前再生成 | 行動者切替時 |
| `src/ui/battle-screen.js:163` | スキル欄再生成 | 操作欄更新時 |
| `src/ui/battle-screen.js:214-215` | ログ表示用span再生成 | ログ更新時 |
| `src/ui/battle-screen.js:351` | 詳細画面内容再生成 | 詳細表示更新時 |
| `src/ui/battle-screen.js:448,490,530` | FXレイヤー全削除 | 終了・スキップ・中断時 |
| `src/ui/battle-screen.js:544` | ルート全削除 | 画面破棄時 |

状態アイコンには `dataset.key` による変更検出があり、同じ内容での再生成を回避している。

根拠：`src/ui/battle-screen.js:127-132`

### 懸念度：高

問題になりやすいのは `applyBeat()` 内の無条件の `drawUnits()`。

```js
for (const p of b.patch) {
  Object.assign(...);
}
drawUnits();
```

根拠：`src/ui/battle-screen.js:426-430`

ログだけのbeat、0msゲージ更新、1人だけのダメージでも全ユニットを更新する。

通常攻撃6回なら最低12beatなので、

```text
12beat × 6ユニット = 72ユニット分の描画処理
```

これにゲージ・MP・特性などのbeatが加わる。

### 改善提案

- `patch.unit` から変更対象IDの集合を作る。
- HP変更時はHP表示とバーだけ更新する。
- ログだけのbeatではユニット描画を省略する。
- 連続する0ms更新はまとめる。
- DOM参照をカード作成時にキャッシュする。

---

## 5.2 強制レイアウトの可能性

### 懸念度：高

特に注目すべきコード。

```js
const restart = (node, cls) => {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
};
```

根拠：`src/ui/battle-screen.js:16`

CSSアニメーションを再実行するため、意図的にレイアウト情報を読み取っている。

さらに数字表示では、カードとルートの両方から `getBoundingClientRect()` を取得する。

根拠：`src/ui/battle-screen.js:362-363`

現在の実行順序は以下。

```text
全ユニットにDOM書き込み
   ↓
shakeのクラス削除
   ↓
offsetWidth読み取り
   ↓
クラス追加
   ↓
getBoundingClientRect読み取り
   ↓
数字DOM追加
   ↓
次の対象のshake
```

全体攻撃では対象ごとにこれを繰り返す。

根拠：`src/ui/timeline.js:97-103`、`src/ui/battle-screen.js:378-386,426-431`

### 推測される影響

- 全体攻撃時のフレーム落ち。
- 弱いスマホで着弾の同時性が崩れる。
- FXを追加した際に描画コストが急増する。

### 改善提案

```text
1. 必要なカード座標をまとめて読み取る
2. 全対象のFX内容を計算する
3. DOM変更をまとめて行う
4. 同一フレームでアニメーション開始
```

また、CSSクラスの再付与をWeb Animations APIの再生に置き換えることも候補になる。

---

## 5.3 タイマーの破棄漏れ

| タイマー | 現状 | 評価 |
|---|---|---|
| beat進行 | `cancelBeat()` で解除 | 良好 |
| ボイス待ち | `live` フラグで二重進行防止 | 良好 |
| 状態アイコンinterval | `destroy()` で解除 | 良好 |
| ローカル対戦loop | `leave()` で解除 | 良好 |
| 長押し判定 | `destroyed` ガードあり | 軽微 |
| 数字削除 | 1,200msの匿名タイマー | 改善余地 |
| カットイン削除 | 匿名タイマー | 改善余地 |
| オーラ削除 | 匿名タイマー | 注意 |
| バナー削除 | 匿名タイマー | 改善余地 |

根拠：`src/ui/timeline.js:15-24`、`src/ui/battle-screen.js:73-80,141-144,386,403,411,419,544`、`src/main.js:482`

### 重要な発見：オーラだけ親要素が違う

数字、カットイン、バナーは `fxLayer` 配下に追加される。

一方、オーラはユニットカードへ直接追加される。

```js
c.append(a);
```

根拠：`src/ui/battle-screen.js:385,402,410,418`

スキップ時の主な削除処理は以下。

```js
fxLayer.replaceChildren();

for (const c of Object.values(cards)) {
  c.classList.remove('lunge', 'shake', 'revive');
}
```

根拠：`src/ui/battle-screen.js:487-492`

**推測**：オーラ表示中にスキップすると、オーラだけが削除タイマーの発火まで残る可能性がある。

恒久的なメモリリークとは断定できない。現在の削除タイマーには有限の期限がある。しかし、今後FX数を増やす場合には共通の破棄管理が望ましい。

### requestAnimationFrame

対象のバトル再生処理では、継続的な `requestAnimationFrame` ループは確認できない。現在はCSSアニメーションと `setTimeout` が中心。

根拠：`src/ui/battle-screen.js:369-443`、`src/ui/timeline.js:15-24`

将来Canvasパーティクルを導入する場合には、`cancelAnimationFrame` と画面破棄を連携させる必要がある。

---

## 5.4 画像読み込み・デコード

`portrait()` は呼ばれるたびに新しい `Image` を生成する。

```js
const probe = new Image();

probe.addEventListener('load', () => {
  pic.style.backgroundImage = ...;
});

probe.src = src;
```

根拠：`src/ui/portrait.js:46-72`

画像には以下の用途がある。

- ユニット顔アイコン。
- 左側の立ち絵。
- 必殺カットイン。
- コスチューム画像。

根拠：`src/ui/portrait.js:39-59`、`src/ui/battle-screen.js:146-153,390-395`

### 懸念度：中〜高

ブラウザの画像キャッシュにより毎回ネットワーク取得されるとは限らない。

ただし、アプリ側で画像のデコード完了を共有・保証する仕組みは、現在の `portrait()` には確認できない。

**推測される問題**

- 初回必殺時だけ立ち絵の表示が遅れる。
- カットイン冒頭に画像が存在しない。
- 高解像度画像のデコードでフレーム落ちする。
- 画像読み込み前にスキップしてもloadコールバックが残る。

### 改善提案

バトル参加者6人分の実際の `portraitSrc()` を使い、戦闘開始時に先読みする。

URL単位で画像・デコードPromiseを管理し、顔アイコン、立ち絵、カットインで共有する。

既存のコスチューム対応と画像欠損時のフォールバックは維持する。

---

## 5.5 CSSの描画コスト

| CSS | 懸念内容 | 根拠 |
|---|---|---|
| `transition: width .45s` | バーの幅変更にレイアウト処理が発生し得る | `style.css:63` |
| `box-shadow` のアニメーション | 継続的な再描画 | `style.css:73` |
| `filter: grayscale(1)` | 戦闘不能カードのフィルター処理 | `style.css:74` |
| `filter: brightness(2.2)` | 被弾時のフィルター | `style.css:130` |
| `filter: brightness(3)` | 復活時のフィルター | `style.css:132` |
| `text-shadow`・文字縁取り | 多数の数字表示時の描画コスト | `style.css:133` |
| カットインの大きな影 | 大面積の描画負荷 | `style.css:140-143` |
| `hue-rotate()`・`saturate()` | 敵側カットインのフィルター合成 | `style.css:143` |
| オーラの6本の発光線 | 対象人数に比例してDOM・影が増加 | `style.css:463-465` |

対象CSSでは `backdrop-filter` の使用は確認できなかった。

### 推奨方針

- HPゲージは将来的に `transform: scaleX()` 方式を検討。
- 移動・拡縮・透明度を中心にする。
- 広い範囲のblurや多重shadowを避ける。
- 全画面フィルターの常時使用を避ける。
- パーティクルには最大数を設定する。

既存の `transform` 中心の踏み込みや数字表示は、今後も利用しやすい。

---

## 5.6 状態の複製コスト

再生開始時には二段階で状態を複製している。

```js
shown = structuredClone(shown);
beats = buildTimeline(result.events, shown, ...);
```

さらに `buildTimeline()` 内部でも、

```js
const work = structuredClone(state);
```

根拠：`src/ui/battle-screen.js:517-518`、`src/ui/timeline.js:60-61`

差分の生成時・適用時にも複製がある。

根拠：`src/ui/timeline.js:79`、`src/ui/battle-screen.js:428`

**評価：低〜中。**

6人規模では、DOM更新や画像デコードより優先度が低いと推測する。ただし、状態異常が大量に積まれる場合にはコストが増える。

入力stateを変更しないことはテストで固定されているため、単純に複製を削る変更は避けたい。

根拠：`tests/timeline.test.js:154`

---

# 6. 共通の演出基盤（FXレイヤー）の差し込み場所

## 6.1 最適な入口

**最優先の差し込み場所は `src/ui/battle-screen.js:369-424` の `runFx()`。**

既に共通FXレイヤーも作成されている。

```js
const fxLayer = el('div', 'fx-layer');
```

根拠：`src/ui/battle-screen.js:51-52`

CSSも全画面オーバーレイに必要な基本条件を備えている。

```css
.fx-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 8;
  overflow: hidden;
}
```

根拠：`style.css:124`

`pointer-events: none` によりFXを追加しても通常のタップ操作を妨げにくい。

---

## 6.2 推奨する差し込み位置一覧

| 優先度 | 位置 | 役割 |
|---|---|---|
| 最高 | `src/ui/battle-screen.js:51-52` | FXマネージャー生成、描画領域確保 |
| 最高 | `src/ui/battle-screen.js:369-424` | 既存FX実行の委譲 |
| 最高 | `src/ui/battle-screen.js:426-434` | beat単位のFX・音声開始 |
| 最高 | `src/ui/battle-screen.js:445-450` | 通常終了時の全FX整理 |
| 最高 | `src/ui/battle-screen.js:487-493` | 行動スキップ時のFX取消 |
| 最高 | `src/ui/battle-screen.js:525-537` | 降参・異常終了時の取消 |
| 最高 | `src/ui/battle-screen.js:544` | FXマネージャー破棄 |
| 高 | `src/ui/battle-screen.js:362-363` | 共通座標変換 |
| 高 | `src/ui/timeline.js:93-112` | 全体攻撃のFX構築 |
| 高 | `src/ui/timeline.js:130-169` | 技・着弾・回復の識別 |
| 中 | `src/ui/portrait.js:44-71` | 画像先読み・共有 |
| 中 | `src/ui/audio.js:141-153` | SE上限・音声先読み |
| 中 | `style.css:124-151` | FX用スタイル拡張 |

---

## 6.3 推奨アーキテクチャ

以下は新規実装する場合の設計案。

```text
src/ui/
├── battle-screen.js
├── timeline.js
├── log.js
├── audio.js
├── portrait.js
└── fx/
    ├── manager.js
    ├── geometry.js
    ├── hit.js
    ├── projectile.js
    ├── cutin.js
    ├── particles.js
    └── profiles.js
```

| モジュール | 責務 |
|---|---|
| `manager.js` | 演出開始、キャンセル、一括破棄 |
| `geometry.js` | カード座標・着弾位置の取得 |
| `hit.js` | 揺れ、火花、会心、衝撃波 |
| `projectile.js` | 飛翔、斬撃、軌跡 |
| `cutin.js` | 必殺、連携、立ち絵 |
| `particles.js` | 粒子描画、上限管理 |
| `profiles.js` | キャラクター・技別の演出設定 |

最初から全ファイルに分割する必要はない。初期段階では `manager.js` と `profiles.js` の2つでも十分と考える。

### 想定API

```js
const fx = createBattleFx({
  root,
  layer: fxLayer,
  cards,
  audio
});

fx.playBeat(beat, context);
fx.cancelAction();
fx.clear();
fx.destroy();
```

これは提案用の疑似コードであり、現行リポジトリには存在しない。

---

## 6.4 FX基盤が管理するべきもの

| 管理対象 | 理由 |
|---|---|
| 生成したDOM | スキップ・中断時の一括削除 |
| `setTimeout` ID | 遅延演出の取り消し |
| `requestAnimationFrame` ID | パーティクルループの停止 |
| Web Animationsのハンドル | 個別・全体キャンセル |
| 行動ごとの識別子 | 前の行動の遅延処理を無効化 |
| 座標キャッシュ | 強制レイアウトの削減 |
| 画像キャッシュ | 初回描画の遅れ軽減 |
| 同時FX数 | 低性能スマホの負荷制御 |

特に、既存の `fxLayer` 配下以外に作られるオーラも管理対象に含める必要がある。

根拠：`src/ui/battle-screen.js:406-411,487-492`

---

## 6.5 演出に必要な情報は既にあるか

| 必要情報 | 有無 | 取得場所 |
|---|---|---|
| 攻撃者ID | あり | `action.actor`, `damage.actor` |
| 被弾対象ID | あり | `damage.target` |
| 会心フラグ | あり | `damage.crit` |
| ダメージ量 | あり | `damage.amount` |
| 被弾後HP | あり | `damage.hp` |
| 技名 | あり | `action.name` |
| 技番号 | あり | `action.skillIndex` |
| 必殺判定 | あり | `skillIndex === 3` |
| 連携判定 | あり | `combo` |
| 回復量 | あり | `heal.amount` |
| 状態異常の種類 | あり | `status.status`, `dot.kind` |
| 強化・弱体方向 | あり | `mod.mult` |
| 対象変更 | あり | `retarget.from`, `retarget.to` |
| かばったキャラ | あり | `cover.guard` |
| 反撃対象 | あり | `counter.target` |
| キャラID | stateから取得可能 | `unit.charId` |
| コスチューム | stateから取得可能 | `unit.costume` |
| 技の定義 | stateから取得可能 | `skillsOf(unit)[skillIndex]` |
| 被弾前HP | 表示用stateから取得可能 | `shown` の差分適用前 |
| 行動開始時の対象ID | `action` にはない | 後続イベントから推定可能 |
| 行動固有ID | なし | 新設またはUI内で採番 |
| 攻撃の演出分類 | 専用項目なし | UI側設定を推奨 |
| 多段攻撃の何段目か | 明示項目なし | UIでの集計または追加 |
| 技別の着弾タイミング | なし | FX設定側を推奨 |
| ヒット地点の画面座標 | なし | DOMから取得 |
| オーバーキルの確定情報 | 専用項目なし | 取得条件によっては追加検討 |

根拠：`src/battle/turn.js:47-54,105-109`、`src/battle/effects.js:37,65-108`、`src/battle/state.js:8-22,43`、`src/ui/battle-screen.js:362-363,426-429`

---

## 6.6 ロジック側への追加を推奨する情報

### 優先度A：行動と効果の対応関係

候補は `actionId`。

```js
{
  type: 'action',
  actionId: 4,
  actor: 'A1',
  skillIndex: 2
}
```

```js
{
  type: 'damage',
  actionId: 4,
  actor: 'A1',
  target: 'B2',
  amount: 250,
  crit: true,
  hp: 300
}
```

**追加するメリット**

- 複数人攻撃の対応付けが明確になる。
- 反撃・追撃・特性発動と区別しやすい。
- 着弾情報を行動開始前に収集できる。
- 行動単位の一括スキップが容易になる。

ただし、既存イベントの順序と `head` を利用し、まずUI内で行動番号を採番する代替案もある。

根拠：`src/ui/timeline.js:67-70,121-127`、`src/battle/turn.js:51`

### 優先度B：行動開始時の対象情報

現在の `action` には対象がない。

根拠：`src/battle/turn.js:51`

攻撃者から対象へ飛ぶ斬撃・弾道を作るには、行動開始時に対象を把握したい。

追加候補は以下。

```js
{
  type: 'action',
  actor,
  skillIndex,
  name,
  mp,
  target
}
```

ここで重要なのは、選択対象と実際の被弾対象を区別すること。

かばう、対象変更、全体攻撃があるため、単一の `target` だけを実際の着弾位置に使う設計には注意が必要。

根拠：`src/battle/turn.js:47`、`src/battle/effects.js:65-74`

### 優先度C：多段・派生攻撃の識別

将来的に多段演出を強化する場合の候補。

- `hitIndex`
- `hitCount`
- `sourceKind`
- `parentActionId`

現在の要件で必須とは判断しない。

---

## 6.7 ロジック側へ追加しない方がよい情報

以下はUI側の演出設定として持つ方が適切。

- パーティクル数。
- 色。
- 画面揺れの振幅。
- フラッシュの明度。
- 再生時間。
- カメラ倍率。
- CSSクラス名。
- 座標。
- SEファイル名。
- スマホの性能別品質。

例えば、キャラクターと技番号をキーにした設定が考えられる。

```js
{
  'character-id': {
    0: {
      motion: 'slash',
      impactMs: 280,
      color: '#ffe39a',
      particles: 8
    },
    3: {
      motion: 'burst',
      impactMs: 950,
      color: '#72dfff',
      particles: 24
    }
  }
}
```

演出用の色や弾道を変更しても、戦闘計算・通信イベント・戦闘乱数への影響が出ない構造にできる。

設計根拠：`docs/adr/0001-layer-dependencies.md:15-22`

---

# 7. リスクと注意点のまとめ

## 7.1 重要度付きリスク一覧

| 重要度 | リスク | 推奨対策 | 根拠 |
|---|---|---|---|
| **最重要** | 演出変更で戦闘結果・乱数消費が変わる | 戦闘rngと演出処理を完全分離 | `docs/adr/0001-layer-dependencies.md:19` |
| **最重要** | オンラインで30秒を超えて入力時間が削られる | 総再生時間の監視・上限設計 | `src/net/host.js:7,80` |
| **最重要** | 再生完了通知の二重送信・早期送信 | 完了処理を一元管理 | `src/ui/battle-screen.js:445-460` |
| **高** | ゴールデンテストの大量差分 | UI描画側の改善を先行 | `tests/golden/compute.js:76-81` |
| **高** | 同時実行でHP・生死・ログ順序が崩れる | 状態差分とログは順序維持 | `src/ui/battle-screen.js:426-450` |
| **高** | 強制レイアウトで全体攻撃が重くなる | 座標一括取得、DOM更新の集約 | `src/ui/battle-screen.js:16,362-386` |
| **高** | 倍速とCSS固定時間が不一致 | FX時間を共通速度設定で調整 | `style.css:125-137` |
| **高** | スキップ後もFXが残る | DOM・タイマー・アニメーションの一括取消 | `src/ui/battle-screen.js:406-411,487-492` |
| **中** | 初回画像・音声の取得遅延 | 対戦参加者単位の先読み | `src/ui/portrait.js:53-71`、`src/ui/audio.js:49-75` |
| **中** | SEが重なりすぎる | 同一SEの連続発音制限・同時数管理 | `src/ui/audio.js:141-144` |
| **中** | ボイスが優先度によって途中停止する | 現行優先度を考慮した演出設計 | `src/ui/audio.js:24-28,146-153` |
| **中** | 大きな影・フィルターによるGPU負荷 | 使用面積・同時数を制限 | `style.css:130,142-143,464-465` |
| **低** | state複製コスト | 実測後に必要な範囲だけ最適化 | `src/ui/timeline.js:61,79` |

---

## 7.2 特に注意したい倍速時の不一致

現在の倍速ではbeatが半分になるが、一部CSSアニメーションの時間は変わらない。

| 演出 | 倍速beat | 実際のCSS時間 | 差 |
|---|---:|---:|---:|
| 通常踏み込み | 400ms | 500ms | +100ms |
| 被弾揺れ | 450ms | 450ms | 0ms |
| ダメージ数字 | 450ms | 1,000ms | +550ms |
| 復活 | 450ms | 700ms | +250ms |
| オーラ | 350ms | 最低400ms | +50ms以上 |
| HPバー | 450ms | 450ms | 0ms |

根拠：`src/ui/timeline.js:7,82`、`src/ui/battle-screen.js:409-411`、`style.css:63,125-137`

数字の余韻など、意図的に残してよいものもある。

一方で、同じカードに短時間で踏み込み・揺れ・復活が発生する場合、複数のCSSアニメーションが `transform` や `filter` を同時に操作し、見た目が競合する可能性がある。

**提案**：カード本体、立ち絵、被弾用の内側要素、発光用オーバーレイでアニメーション対象を分離する。

---

## 7.3 推奨する実装順序

### 第1段階：既存の時間・戦闘イベントを保った演出強化

- 共通FXマネージャーの導入。
- 通常攻撃の着弾火花。
- 会心専用の衝撃波。
- 回復光。
- 状態異常別の色分け。
- 防御・回避専用の視覚効果。
- FXの一括キャンセル。
- 画像・音声先読み。

主な変更候補：`src/ui/battle-screen.js:369-434`、`style.css:124-151`、`src/ui/portrait.js:44-71`

戦闘イベントとbeatを維持することで、既存ゴールデン値への影響を小さくできる。

### 第2段階：描画負荷の削減

- 変更対象だけのユニット更新。
- 0ms更新の一括描画。
- カード座標の一括取得。
- 固定時間CSSの整理。
- 発音数・粒子数の上限設定。
- スキップ時の残留FX解消。

主な変更候補：`src/ui/battle-screen.js:91-144,362-443`

### 第3段階：攻撃と被弾の並行化

- 行動単位のタイムライン管理。
- 踏み込み途中に着弾。
- ボイスと被弾を同時進行。
- 必殺演出の終盤から着弾開始。
- 等速・倍速の時間再設計。
- オンライン30秒上限への対応。

主な変更候補：`src/ui/timeline.js:7-24,60-155`、`src/ui/battle-screen.js:437-460`

この段階では `tests/timeline.test.js` とゴールデンテストの期待値を、意図した仕様変更として精査する必要がある。

### 第4段階：技固有演出の高度化

- キャラクター・技ごとの専用モーション。
- カットイン背景の個別化。
- 飛翔体・多段斬撃。
- 全体必殺の連続着弾。
- 連携専用の複数キャラクター演出。
- 必要に応じて `actionId` などの戦闘イベント拡張。

---

# 結論

このリポジトリのバトル演出は、既に以下の基盤を備えている。

- 戦闘結果の構造化イベント。
- 表示用stateの分離。
- 時間付きタイムライン。
- 複数対象の同時表示。
- 共通FXレイヤー。
- ボイス優先度制御。
- 行動スキップ。
- オンライン再生完了通知。
- 300試合のゴールデンテスト。

根拠：`src/battle/turn.js:213`、`src/ui/timeline.js:60-112`、`src/ui/battle-screen.js:51-52,426-460`、`src/ui/audio.js:24-28`、`tests/golden.test.js:11`

**最も推奨する方針は、既存の `runFx()` を入口として共通FX基盤を整備し、その後に攻撃モーションと被弾の時間を重ねること。**

通常攻撃6人分の基準時間10.2秒には、演出の因果関係を維持しながら6〜7秒程度まで短縮できる可能性がある。ただし、これは提案した時間配分による試算であり、実測値ではない。

最初の演出強化に関しては、会心フラグ、攻撃者、被弾者、技番号、ダメージ量など必要な情報の大半が既に存在する。戦闘ロジックへの新規フィールド追加は、技固有の飛翔演出や複雑な派生攻撃の対応関係が必要になった段階で検討するのが適切と判断する。

**コード変更なし・テスト実行なし。静的分析のみで完了。**