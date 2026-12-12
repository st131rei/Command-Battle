# 育成・愛情度・飴・編成 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 手持ちのキャラを訓練・飴・ポイント振りで育て、3人の編成を3つまで保存し、その編成(育成・覚醒・愛情度を反映したステータス)で対戦・練習できる(WBS 8)。

**Architecture:** 育成の計算(`src/game/growth.js`)と編成の検証(`src/game/teams.js`)は DOM に触れない純粋なモジュールにして自動テストする。セーブ(`save.js`)には項目を足すだけ(工程7で知らない項目を残す作りにしてある)。画面は `src/ui/roster-screen.js`(キャラ一覧・育成)と `src/ui/team-screen.js`(編成)。対戦と練習は選んでいる編成の `Fighter[]` を使う。

**Tech Stack:** 素の ES modules、`node:test`、localStorage。

**Spec:** `docs/superpowers/specs/2026-12-12-command-battle-design.md` §5.8(覚醒)・§5.9・§5.10・§5.11(編成データの交換)。受け入れ基準は Vault の `03_Projects/Command-Battle.md`「育成・愛情度」「編成・保存」節。

## Global Constraints
- 数値はすべて `src/game/growth.js` の `GROWTH` にまとめる(遊んで直すときはここだけ触る)。作り手判断の初期値:
  - 経験値: 訓練1回 +100。次のレベルまで `10 × L + 10`(L = 今のレベル)。上限 Lv50(約130回の訓練で到達)。経験値は累計で持ち、レベルは累計から計算する
  - ポイント: レベルが1上がるごとに 3。1ポイントで HP +8、MP/攻撃/防御/素早さ/集中 +2。必殺ゲージは対象外
  - 上限: 各ステータスは `基本値 × 上限倍率`(SR 1.8・SSR 2.0)まで。キャラデータに `cap` があればそれを使う(工程9で個別に決められる)
  - 愛情度 0〜100(初期100)。訓練1回 −3(0 未満にならない)、飴1個 +1(100 を超えない、飴が無い・100 のときはあげられない)
  - 補正: 90 以上 ×1.1、50 以上 ×1.0、50 未満は `0.7 + 0.3 × 愛情度/50`(0 で ×0.7)
  - 覚醒: 1回ごとに全ステータス +4%
  - 最終値 = `round(min(上限, 基本値 + 振り × 1ポイント分) × (1 + 0.04 × 覚醒) × 愛情度補正)`
- 振り直しは無料で、全ポイントが未振りに戻る
- 編成: 3人・同じキャラ不可・同じ友人の SR と SSR は同時に入れられない・手持ちのキャラだけ。3枠まで保存、どれか1つを「使う編成」にする
- 対戦・練習は「使う編成」を使う。編成が無い(または手持ちから外れて無効になった)ときは、対戦は「編成を作ってください」と出して始めない。練習は仮編成で始める
- セーブの roster[id] に `points: { hp, mp, atk, def, spd, foc }`(0 以上の整数)を足す。top に `activeTeam: 0..2` を足す。`teams` は `[ids|null, ids|null, ids|null]`。読むときに検証し、壊れた枠は null 扱い
- 画面の文言は日本語。コミットメッセージは日本語、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus
1. **振れるポイントを超えて振る・上限を超える・負に戻す**: できない(Task 1 にテスト)
2. **Lv50 を超える経験値**: レベルは 50 で止まり、ポイントも増えない(Task 1 にテスト)
3. **飴が0個、愛情度100で飴をあげる**: 何も変わらない(飴が減らない)(Task 1 にテスト)
4. **保存された編成が壊れている・知らないキャラ・同じ友人の SR/SSR**: 無効として扱い、対戦に使わない(Task 2 にテスト)
5. **育成後のステータスがバトルで使われる**: 編成から作った Fighter の stats が画面の表示と同じ(Task 2 にテスト、Task 3 の手動確認)

---

### Task 1: 育成の計算(growth)

**Files:** Create `src/game/growth.js`、Test `tests/growth.test.js`。Modify `src/game/save.js`(points の正規化)

**Interfaces:**
- `export const GROWTH`(上の値)、`export const STAT_KEYS = ['hp','mp','atk','def','spd','foc']`
- `export function levelOf(exp) -> { level, into, need }`(Lv50 では `need: 0`)
- `export function pointsTotal(exp)`、`export function pointsLeft(own)`
- `export function affectionMul(a)`、`export function capOf(charId, stat)`
- `export function statsOf(charId, own) -> { hp, mp, atk, def, spd, foc }`
- `export function train(save, id) -> save`、`export function feedCandy(save, id) -> save`(変えられないときは同じ save を返す)
- `export function assign(save, id, stat, delta) -> save`(delta は +1/−1。残りポイント・上限・0 未満の範囲外なら同じ save)
- `export function resetPoints(save, id) -> save`
- 持っていない id には何もしない(同じ save)

- [ ] テスト → 失敗を確認 → 実装 → `npm test` 全 PASS → コミット `ゲーム: 育成・愛情度・飴の計算`

### Task 2: 編成(teams)

**Files:** Create `src/game/teams.js`、Test `tests/teams.test.js`

**Interfaces:**
- `export function teamError(save, ids) -> string | null`(「3人選んでください」「同じキャラは入れられません」「同じ友人の SR と SSR は一緒に入れられません」「持っていないキャラがいます」)
- `export function setTeam(save, slot, ids) -> save`(無効なら同じ save)、`export function setActive(save, slot) -> save`
- `export function teamsOf(save) -> [ids|null ×3]`(壊れた枠は null)
- `export function activeTeam(save) -> ids | null`
- `export function fightersOf(save, ids) -> Fighter[]`(`{ charId, stats: statsOf(...) }`)
- [ ] テスト → 失敗を確認 → 実装 → `npm test` 全 PASS → コミット `ゲーム: 編成の検証と保存`

### Task 3: 画面とつなぎ込み

**Files:** Create `src/ui/roster-screen.js`・`src/ui/team-screen.js`、Modify `index.html`・`style.css`・`src/main.js`

- ホームに「キャラ」「編成」。ホームの使う編成の名前を表示(無ければ「編成なし」)
- キャラ画面: 左に手持ち一覧(名前・ランク・Lv・覚醒・愛情度)、右に選んだキャラの詳細(Lv・経験値バー・愛情度・6ステータスの最終値と +/− ・残りポイント・「訓練」「飴をあげる(残り n)」「振り直し」)
- 編成画面: 3つの枠(タブ)、各枠に3人、手持ちからタップで入れる/外す、エラーは文言で出す、「保存」「この編成を使う」
- 対戦(部屋を作る/入る)と練習は `fightersOf(save, activeTeam(save))` を使う。無ければ対戦は始めずに案内、練習は仮編成
- [ ] `npm test` 全 PASS
- [ ] 手動確認(Chrome、844×390 で収まる): 訓練で経験値と Lv が上がり愛情度が下がる / Lv50 で止まる / 飴で愛情度 +1・飴が減る / ポイント振り・上限・振り直し / 愛情度を変えるとステータス表示が上下 / 編成のエラー3種 / 保存→再読み込みで残る / 編成で練習するとバトルの HP がキャラ画面の値と一致 / 編成なしで対戦しようとすると案内
- [ ] コミット `画面: キャラ育成と編成`
