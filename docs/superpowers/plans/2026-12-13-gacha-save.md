# ガチャ・石・保存 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 石でガチャ(単発・10連)を引いてキャラ・飴が手に入り、その状態が端末に残り、テキストで書き出し・読み込みできる(WBS 7)。

**Architecture:** セーブデータの形・読み書き・書き出し/読み込み(`src/game/save.js`)とガチャの抽選・重複処理(`src/game/gacha.js`)は DOM に触れない純粋なモジュールにして自動テストする。画面(`src/ui/gacha-screen.js`、設定画面のデータ欄)と、対戦終了時の石の付与は `main.js` / `lobby.js` でつなぐ。

**Tech Stack:** 素の ES modules、`node:test`、localStorage。

**Spec:** `docs/superpowers/specs/2026-12-12-command-battle-design.md` §5.8・§5.12・§6。受け入れ基準は Vault の `03_Projects/Command-Battle.md`「ガチャ・石」「編成・保存」節。

## Global Constraints
- 確率: SSR 3% / SR 10% / 飴 87%(飴は 1〜10 個、等確率)。SSR・SR はそのランクのキャラから等確率で1体
- 石の単位(作り手判断): **1回 = 10 石**。初回 1000 石(100連分)。対戦を1回終えるたびに +100 石(10連分、勝敗で差なし)。練習では増えない
- 重複: 同じキャラ・同じランクは、覚醒 5 回まで(1回ごとに全ステータス +4%)、6 回目以降は経験値に変換(作り手判断: SR 100 / SSR 300)
- 飴は手持ちの数として持つ(あげる操作は工程8)
- 保存は localStorage の 1 キー `cb-save`。形に `v: 1` を持たせ、読み込み時に欠けた項目は初期値で埋める(工程8で項目を足しても古いデータが読める)
- 書き出しは `CB1:` + JSON の base64(UTF-8)。読み込みは形を確かめ、壊れていれば今のデータを変えずにエラーを出す
- 画面の文言は日本語。コミットメッセージは日本語、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus
1. **保存領域が使えない・壊れている**(プライベートブラウズ、JSON でない値): 例外にならず初期データで遊べる(Task 1 にテスト)
2. **石が足りないのに引く**: 引けない(石が負にならない)。10連は 100 石未満なら押せない(Task 2 にテスト)
3. **他人の書き出しや途中で切れたテキストの読み込み**: 今のデータを壊さない(Task 1 にテスト)
4. **10連の中で同じキャラが2回出る**: 1回目は新規、2回目は覚醒として順番どおりに処理される(Task 2 にテスト)
5. **対戦終了の石の付与が二重になる**(結果の後の切断、ホームに戻る操作): 1試合につき1回だけ(Task 3 の手動確認)

---

### Task 1: セーブデータ(save)

**Files:** Create `src/game/save.js`、Test `tests/save.test.js`

**Interfaces:**
- `export const SAVE_KEY = 'cb-save'`、`PULL_COST = 10`、`START_STONES = 1000`、`BATTLE_REWARD = 100`
- `export function newSave() -> Save` — `{ v:1, stones:1000, candy:0, roster:{}, teams:[] }`
- `export function normalize(raw) -> Save | null` — オブジェクトでなければ null。stones/candy は 0 以上の整数(違えば初期値)、roster は `CHARACTERS` にある id だけ残し、各 `{ awaken:0..5 の整数, exp:0 以上の整数, affection:0..100(既定100) }` に整える。teams は配列(中身は工程8)
- `export function loadSave(storage) -> Save` — 読めない・壊れていれば `newSave()`
- `export function writeSave(storage, save) -> boolean`
- `export function exportSave(save) -> string`、`export function importSave(text) -> { ok:true, save } | { ok:false, error:string }`
- `export function addStones(save, n) -> Save`

- [ ] テスト: newSave の値 / normalize が知らないキャラ・負の石・小数・文字列を直す / loadSave が null 保存領域・JSON でない値・getItem が例外でも newSave / writeSave→loadSave の往復 / export→import の往復(日本語を含んでも) / import が `CB1:` 無し・base64 でない・JSON でない・形が違うと ok:false / addStones
- [ ] 失敗を確認 → 実装 → `npm test` 全 PASS → コミット `ゲーム: セーブデータと書き出し/読み込み`

### Task 2: ガチャ(gacha)

**Files:** Create `src/game/gacha.js`、Test `tests/gacha.test.js`

**Interfaces:**
- `export const RATES = { SSR: 0.03, SR: 0.10 }`、`export const DUP_EXP = { SR: 100, SSR: 300 }`、`MAX_AWAKEN = 5`
- `export function rollOne(rng) -> { kind:'char', charId } | { kind:'candy', count }` — `r < 0.03` SSR、`r < 0.13` SR、それ以外は飴(`1 + floor(rng()*10)`)
- `export function pull(save, times, rng) -> { save, results } | { save, results: null, error:'stones' }` — times は 1 か 10。石が `times*PULL_COST` 未満なら変化なし。結果は `{ kind:'new'|'awaken'|'exp'|'candy', charId?, awaken?, exp?, count? }` を引いた順に
- [ ] テスト: rollOne の境界(0.0299→SSR、0.03→SR、0.1299→SR、0.13→飴、飴の数 1 と 10)/ 1000 回の割合が SSR 1〜6%・SR 6〜15%(シード固定)/ 石が減る / 石不足で変化なし / 新規→覚醒1..5→経験値(SR 100、SSR 300) / 10連の中での重複が順に処理される / 飴が加算される
- [ ] 失敗を確認 → 実装 → `npm test` 全 PASS → コミット `ゲーム: ガチャの抽選と重複`

### Task 3: 画面とつなぎ込み

**Files:** Create `src/ui/gacha-screen.js`、Modify `index.html`・`style.css`・`src/main.js`・`src/ui/lobby.js`

- ホームに「ガチャ」。ガチャ画面: 石の数、「1回(10石)」「10回(100石)」(足りなければ押せない)、結果一覧(SSR 金・SR 紫・飴は灰。新規 / 覚醒 n / 経験値 +n / 飴 ×n)、手持ちの数と飴の数、戻る
- 設定画面に「データ」: 「書き出す」(テキスト欄に表示して全選択、コピーも試みる)、「読み込む」(テキスト欄に貼って押す。成功・失敗を表示。成功したら保存)
- `startOnline` に `onMatchEnd()` を追加し、決着の結果を受け取ったとき 1 試合に 1 回だけ呼ぶ。main はそこで `addStones(save, BATTLE_REWARD)` して保存
- 起動時に `loadSave`、変更のたびに `writeSave`
- [ ] `npm test` 全 PASS
- [ ] 手動確認(Chrome): 初回 1000 石 / 単発で 990 / 10連で結果10件 / 石不足で押せない / 再読み込みで残る / 書き出し→データ消去→読み込みで戻る / 壊れたテキストでエラー表示・データ不変 / オンライン対戦を最後まで遊ぶと両方 +100、その後の切断やホームに戻るで増えない
- [ ] コミット `画面: ガチャとデータの書き出し/読み込み`
