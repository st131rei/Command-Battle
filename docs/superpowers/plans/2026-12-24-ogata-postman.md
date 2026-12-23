# おがた SSR〈郵便屋さん〉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 限定キャラ `ogata-ssr-post` を、新しい技の種類 3つ(parcel / refuse / lottery)と特性 redeliver つきで足し、専用ガチャと全員への配布で出す。

**Architecture:** バトルのエンジン(`src/battle`)に新しい種類を `EFFECTS` の項目として足し、荷物は `state.parcels` に持つ。コマンドに `delay` を足し、アンカーの `anchor` と同じ流れでピッカー → コマンド → オンラインに乗せる。入手は なおと〈バースデーボーイ〉と同じ `SPECIAL_BANNERS` と `GIFTS`。

**Tech Stack:** 素の ES モジュール、`node --test`(`npm test`)。

**Spec:** `docs/superpowers/specs/2026-12-24-ogata-postman-design.md`

## Global Constraints
- id `ogata-ssr-post`、二つ名「郵便屋さん」、role `attack`、`voice: 'ogata'`。base: HP 650 / MP 50(`b()` で mpScale がかかる)/ 攻撃 120 / 防御 115 / 素早さ 75 / 集中 30、gaugeMax 120、trait `redeliver`
- 技の名前と数字は設計書のとおり(郵便バイク 120+自分の攻撃 ×1.2 2ターン / 時間指定便 MP15 威力 1:150 2:200 3:300 / 受取拒否 MP15 30% / 年賀状、全員分! 160 全体+くじ 10/30/60%、連携で 10/90%)
- **強さは測るだけ。数字を変えない**(ユーザー指示)
- 画面の文言に説明のかっこ書きを付けない。値はそのまま見せる
- ゲームの変化はお知らせ(`src/game/news.js`)を同じ push に入れる
- 既存の golden(`tests/golden`)は、このキャラを足したことによる追加以外で変わってはいけない。変わったら挙動を壊している

## Review Focus
1. 荷物の宛先がかばうの構えの味方の隣にいる → かばうに吸われず宛先に届く(Task 1 のテスト)
2. おがたが荷物を出したあと、そのターン中に倒れる/ターンの終わりの継続ダメージで倒れる → その場で全部届き、二重に届かない(Task 1)
3. オンライン対戦で `delay` が送られてこない・4 などの不正値 → 2 として扱い、両端末で同じ結果(Task 1 の normalizeCommands テスト)
4. 受取拒否を、何も受けていない・弱体もない状態で使う → ダメージ 0 の表示を出さず「効果なし」(Task 2)
5. 前のターンの選択が残る仕組みで、時間指定便の届くターンも残る。倒れた宛先なら未選択に戻る(Task 5)

---

### Task 1: 時間指定便と特性「再配達」(エンジン)

**Files:**
- Modify: `src/battle/effects.js`(`EFFECTS.parcel`、荷物を届ける `deliverParcels`、`applyHpLoss` に再配達、`endOfTurn` の先頭で届ける)
- Modify: `src/battle/commands.js`(`normalizeCommands` が parcel の技に `delay` を付ける)
- Modify: `src/battle/turn.js`(`act` が `cmd.delay` を `applySkill` の opts に渡す)
- Modify: `src/battle/state.js`(`createBattle` の戻り値に `parcels: []`)
- Modify: `src/data/validate.js`(KINDS に `parcel`、TRAITS に `redeliver`、parcel は `powers` が {1,2,3} の正の数)
- Test: `tests/postman.test.js`(新規。テスト用のキャラは `CHARACTERS` に一時的に足すのではなく、Task 4 の前は p1〜p3 のような hidden の仮キャラを tests の中で作る)

**Interfaces:**
- Produces: 技 `{ name, kind: 'parcel', target: 'enemy', mp, powers: { 1: 150, 2: 200, 3: 300 } }`
- Produces: `state.parcels: Array<{ from: unitId, to: unitId, power: number, due: turnNumber }>`。`due = 出したターン + delay`
- Produces: イベント `{ type: 'parcel', actor, target, delay, due }`(出したとき)、`{ type: 'deliver', actor, target }` のあと普通の `damage` イベント
- Produces: コマンド `{ skill, target, delay?: 1|2|3 }`。parcel の技のときだけ付く。無い・不正は 2

- [ ] **Step 1: 失敗するテストを書く**
  - `parcel: 2ターン後に届く` — 1ターン目に delay 2 で出す → 1・2ターン目の終わりには届かず、3ターン目の終わりに `deliver` と `damage` が出る。`state.parcels` は空になる
  - `parcel: 届いた時点の攻撃で計算` — 出したあとにおがたに攻撃 ×1.44 の強化を入れた場合と入れない場合で、同じ乱数で比べるとダメージ比が 1.44(丸め誤差 ±1)
  - `parcel: かばうに吸われない` — 宛先の味方がかばうを構えていても、宛先がダメージを受ける
  - `parcel: 宛先が倒れたら消える`
  - `redeliver: 倒れたらその場で全部届く` — 荷物2個を出したあと、おがたの HP を 0 にする攻撃を受ける → その場で `deliver` が2回。そのあとターンの終わりに二重に届かない
  - `normalizeCommands: delay` — parcel の技で delay 未指定・0・4・'2' → 2。1・3 はそのまま。parcel でない技には delay を付けない

- [ ] **Step 2: `npm test` で新しいテストが落ちるのを確認する**

- [ ] **Step 3: 実装する**
  - 届けるダメージは `calcDamage(from, to, power, rng, { mult: lateMultiplier(state.turn) })` を使い、ゲージ・倒れたときの処理は `dealDamage` と同じにする(反撃・かばうは通さない)。
  - `endOfTurn` の先頭で、`due === state.turn` の荷物を、出した順に届ける(継続ダメージより前。強化がまだ残っている)。
  - 再配達は `applyHpLoss` で `unit.alive = false` にした直後(`tryRevive` が失敗したあと)に、その unit が `from` の荷物を全部届ける。届けている途中に宛先が倒れたら、残りのその宛先の荷物は消す。

- [ ] **Step 4: `npm test` が全部通るのを確認する**(golden は変わらない)

- [ ] **Step 5: コミット**

### Task 2: 受取拒否(エンジン)

**Files:**
- Modify: `src/battle/effects.js`(`EFFECTS.refuse`、`dealDamage` で `target.takenThisTurn += amount`、`coverTarget` と反撃の対象に refuse を足す)
- Modify: `src/battle/turn.js`(`resolveTurn` の始めに全員の `takenThisTurn = 0`)
- Modify: `src/battle/state.js`(`makeUnit` に `takenThisTurn: 0`)
- Modify: `src/data/validate.js`(KINDS に `refuse`、`ratio` が 0〜1)
- Test: `tests/postman.test.js`

**Interfaces:**
- Produces: 技 `{ name, kind: 'refuse', target: 'enemy', mp, ratio: 0.3 }`
- Produces: イベント `{ type: 'refuse', actor, target, amount, moved: { mods, healBlock, dots } }` のあと、amount > 0 なら `damage` イベント

- [ ] **Step 1: 失敗するテストを書く**
  - `refuse: そのターンに受けた攻撃の30%` — 同じターンに先に 100 と 60 を受けた → 48 を返す。防御・会心・乱数は使わない(乱数を消費しない)
  - `refuse: アンカーで ×1.5` — 同じ条件で anchor → 72
  - `refuse: 継続ダメージは数えない` — 前のターンの終わりの毒は数えない
  - `refuse: 弱体・回復無効・継続ダメージを移す` — 残りターンそのまま相手へ、自分からは消える。毒は相手が `poisonImmune` なら消える。食撃は `from` がおがたになる
  - `refuse: 何もなければ効果なし` — 受けたダメージ 0・移すものなし → `noEffect` だけ、`damage` は出ない
  - `refuse: かばうに吸われ、反撃を受ける` — 宛先の味方のかばう・宛先の化勁が普通の単体攻撃と同じに働く

- [ ] **Step 2: 落ちるのを確認する**
- [ ] **Step 3: 実装する** — 返すダメージは `Math.round(takenThisTurn × ratio × (opts.mult ?? 1))`。サドンデス・深層・被ダメ軽減はかけない。HP を減らす・ゲージ・倒れたときは `dealDamage` と同じ処理を通す(共通の小さな関数に分ける)
- [ ] **Step 4: `npm test` が全部通るのを確認する**
- [ ] **Step 5: コミット**

### Task 3: 年賀くじ(エンジン)

**Files:**
- Modify: `src/battle/effects.js`(`EFFECTS.lottery`)
- Modify: `src/battle/turn.js`(`fireSpecial`: 連携の追加効果に同じ kind があれば、本体の `also` のその kind を置き換える)
- Modify: `src/data/validate.js`(KINDS に `lottery`、`odds` が3つの和 1)
- Test: `tests/postman.test.js`

**Interfaces:**
- Produces: 技 `{ name, kind: 'lottery', target: 'allyAll', mp: 0, odds: [0.1, 0.3, 0.6] }`(1等・2等・3等の順)。連携用は `odds: [0.1, 0.9, 0]`
- Produces: イベント `{ type: 'lottery', unit, prize: 1|2|3 }`。そのあと各等の普通のイベント(gauge / mod / heal)
- 1等 = 必殺ゲージを gaugeMax に。2等 = `{ stat: 'atk', mult: 1.3, turns: 2 }`。3等 = 最大 HP の 15% 回復(`healScale` はかけない)

- [ ] **Step 1: 失敗するテストを書く**
  - `lottery: 一人1回ずつ、乱数1つで等が決まる` — 乱数 0.05 → 1等、0.2 → 2等、0.5 → 3等
  - `lottery: 連携では3等が出ない` — 連携の必殺技で、乱数 0.99 でも 2等。くじは1回だけ(本体の分と二重に引かない)
  - `lottery: その場で効く` — 2等を引いた味方がこのターンのあとで攻撃すると攻撃 ×1.3 が乗る
- [ ] **Step 2: 落ちるのを確認する**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: `npm test` が全部通るのを確認する**
- [ ] **Step 5: コミット**

### Task 4: キャラのデータと説明の文

**Files:**
- Modify: `src/data/characters.js`(`LIMITED` に `{ ...limited('post', '郵便屋さん', 'attack', char('ogata', 'おがた', 'SSR', …)), voice: 'ogata' }`)
- Modify: `src/ui/describe.js`(parcel / refuse / lottery の技の説明)、`src/ui/rulebook.js`(新しい種類・特性 redeliver の説明、TRAITS に redeliver)、特性名の表(`redeliver` = 再配達)
- Modify: `src/ui/log.js`、`src/ui/timeline.js`(parcel / deliver / refuse / lottery の1行ログ)
- Modify: `tests/golden/stats.json`・`texts.json` は `scripts/golden-update.mjs` で、**このキャラの追加分だけ**増えることを差分で確かめてから更新
- Test: `tests/postman.test.js`、`tests/data.test.js`(validateData がエラーなし)

**Interfaces:**
- Consumes: Task 1〜3 の技の形
- Produces: `CHARACTERS['ogata-ssr-post']`

- [ ] **Step 1: テストを書く** — `ogata-ssr-post` が `validateData` を通る、`limited === 'post'`、`displayName` が「おがた〈郵便屋さん〉」、恒常ガチャと CPU のランダムな相手に出ない、各技の説明文に「150」「200」「300」「30%」が出る
- [ ] **Step 2: 落ちるのを確認する**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: `npm test` が全部通るのを確認する**(golden の差分はこのキャラの分だけ)
- [ ] **Step 5: コミット**

### Task 5: 技を選ぶ画面・CPU・バトル画面の見せ方

**Files:**
- Modify: `src/ui/picker.js`(`picks[id].delay`、`setDelay(state, p, unitId, delay)`、`createPicker` で前のターンの delay を引き継ぐ、`commandsOf` に delay を入れる)
- Modify: `src/ui/battle-screen.js`(時間指定便を選んでいる間、アンカーのボタンの近くに「1・2・3」のボタン。選んだ札の表示に「2ターン後」。荷物の宛先の札に📦と残りターンの数字。くじの結果、1等は目立たせる)
- Modify: `src/battle/ai.js`(CPU が parcel を選んだら delay を選ぶ。選び方は任せる)
- Test: `tests/picker.test.js`、`tests/cpu.test.js`

**Interfaces:**
- Consumes: Task 1 のコマンドの `delay`、`state.parcels`
- Produces: `setDelay(state, p, unitId, delay: 1|2|3) -> Picker`

- [ ] **Step 1: テストを書く** — 未選択の既定は 2、`setDelay` で 3 → `commandsOf` に `delay: 3`、次のターンの `createPicker` で 3 が残る、宛先が倒れていたら選択ごと消える。CPU のコマンドに parcel のとき 1〜3 の delay が入る
- [ ] **Step 2: 落ちるのを確認する**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: `npm test` が通り、`python scripts/ui-check.py`(画面の確認)でバトル画面を開いて、ボタン・📦の数字・くじの表示を目で確かめる**
- [ ] **Step 5: コミット**

### Task 6: キャラの詳細の「仕様」タブ

**Files:**
- Create: `src/ui/spec-lines.js`(`specLines(charId) -> Array<{ h: string, p: string[] }>`: 技ごとの自動の行のあとに `CHARACTERS[charId].spec` を足す)
- Modify: `src/ui/char-detail.js`(`showCharDetail` の上に「ステータス」「仕様」のタブ。切り替えても開いたまま、育成ボタンはステータス側)
- Modify: `src/ui/battle-screen.js`(`showDetail` に同じタブ。仕様側は再生が進んでも描き直さない)
- Modify: `src/data/characters.js`(`ogata-ssr-post` に `spec`)、`src/data/validate.js`(`spec` は任意、あれば h は文字列・p は文字列の配列)
- Modify: CSS(`css/parts.css` のタブ。既存の画面のタブの見た目に合わせる)
- Test: `tests/spec-lines.test.js`

**Interfaces:**
- Consumes: 技のデータの形(Task 1〜4)
- Produces: `specLines(charId)`

- [ ] **Step 1: テストを書く** — 全キャラで `specLines` が技4つ分の見出しを返し、例外を出さない。なかた SSR のかばうの行に「誰よりも先に動く」「1.3 倍」、すがい〈冬の選手権〉のロングシュートに「威力 150」「MP 15」、おがた〈郵便屋さん〉には手書きの見出しが自動の行のあとに出る
- [ ] **Step 2: 落ちるのを確認する**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: `npm test` が通り、画面の確認でガチャの詳細とバトル中の長押しの両方でタブを切り替えて確かめる**
- [ ] **Step 5: コミット**

### Task 7: 絵・専用ガチャ・配布・お知らせ・強さの測定

**Files:**
- Create: `assets/chars/ogata-ssr-post.jpg`(Codex が描く。郵便局員の制服のおがた、年賀状の束。実在の人・既存作品の絵柄をまねない。Claude が見てから入れる)、覚醒石(`scripts/make-awaken-stones.ps1`)
- Modify: `src/ui/portrait.js`(顔の位置)
- Modify: `src/data/banners.js`(`{ id: 'ny-ogata', name: 'おがたお正月ガチャ', pickup: 'ogata-ssr-post', start: jst(2027, 1, 1), end: jst(2027, 1, 4) }`)
- Modify: `src/data/gifts.js`(`id: 'ny-ogata-2027'`、お祝いの見出し「あけましておめでとう!」、本文「新年を記念して、おがた SSR〈郵便屋さん〉をプレゼント!」)
- Modify: `src/game/news.js`(お知らせ1件)、`sw.js`・`precache.json`(版の印と新しい絵)
- Modify: `src/data/power.js`(測った値をそのまま書く)
- Test: `tests/special.test.js`、`tests/gifts.test.js`、`tests/news.test.js`

- [ ] **Step 1: テストを書く** — 専用ガチャが 1/1〜1/3 だけ出る、プレゼントが1回だけ受け取れる
- [ ] **Step 2: 落ちるのを確認する**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: `node scripts/power-calibrate.mjs` で `ogata-ssr-post` と `sugai-ssr-w1` を同じ条件で測る。値は power.js に書くだけで、キャラの数字は変えない。結果をユーザーに報告**
- [ ] **Step 5: `npm test` が全部通るのを確認して、コミット**(dev への push は Claude の判断でよい。main はユーザーの承認を待つ)
