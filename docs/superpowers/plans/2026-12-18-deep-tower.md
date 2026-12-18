# 深層の塔+交換所の雫 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> この案件では、実装は Codex(`codex exec -s workspace-write`)、差分の確認・画面の確認・コミットは Claude。

**Goal:** 30階の「深層の塔」(初めて勝った階で深層の雫)と、イベント交換所の雫(300 メダル・3個まで)を dev に入れる。

**Architecture:** 階の表は `src/data/tower.js`、計算(相手づくり・報酬・セーブ)は DOM に触れない `src/game/tower.js`、画面は `src/ui/tower-screen.js`。バトルは今の CPU 戦の `runCpuBattle`(src/main.js)をそのまま使う。入口は DEEP_READY のときだけ出す。

**Tech Stack:** バニラ JS の ES モジュール(importmap)、テストは `npm test`(node --test)。

**Spec:** `docs/superpowers/specs/2026-12-18-deep-tower-design.md`

## Global Constraints
- 塔に挑む条件はない。挑めるのは「勝った一番上の階 + 1」まで(最初は1階だけ)
- 雫・星片は初めて勝った階でだけ。勝ったことのある階は練習(何ももらえない)。周回の稼ぎはなし
- 初めて勝った階: 雫 1(10・20・30階は 3)+ 星片 100。30階まで全部で雫 36
- 5階: SSR は1人まで(`one-ssr`)・15階: 回復なし(`no-heal`)・25階: かばうなし(`no-guard`)。縛りに合わない編成では挑めない
- 相手は階ごとに決まる(階の番号を種にした乱数)。CPU の賢さは 1。10階から深層の特別な効果を持つ
- 塔の勝ち負けは戦績(records)・ランク経験値に入れない。キャラの経験値は CPU 戦と同じく入らない(育成は飴)
- 新しい絵・声は使わない。オンライン対戦には影響させない
- 交換所: w1 に `{ id: 'x-drops', kind: 'drops', amount: 1, price: 300, limit: 3 }`。DEEP_READY が false なら交換所に出さない
- 文言は日本語。お知らせ(news.js)を足す。版の印(?v=)は Claude が上げる

## Review Focus
- 編成なし(activeTeam が null)で塔を開いた → 「挑む」を押せず「編成が必要です」を出す(ランダムな3人では挑ませない)
- 同じ階の初勝利を2回記録しない(勝利のあと別のタブで同じ階に勝つ・セーブを読み直す)→ 雫は1回だけ
- 壊れた save.tower(数字でない・範囲外・重複)→ 正規化で { best: 0, cleared: [] } 相当に直り、cleared は 1〜30 の整数で重複なし
- 30階に勝ったあと → 「次の階」は出ない(31階には挑めない)
- 途中で閉じた塔のバトル → CPU 戦と同じく次に開いたとき負け扱い(beginMatch の流れ)で、雫は増えない

---

### Task 1: 交換所の雫

**Files:**
- Modify: `src/data/events.js`(w1 の exchange に x-drops。コメントの「深層解放を出すまで並べない」を「DEEP_READY のときだけ出す」に)
- Modify: `src/ui/event-screen.js`(`exchangeTab({ ..., deepReady = false })`。false なら kind 'drops' を並べない)
- Modify: `src/main.js`(exchangeTab に `deepReady: DEEP_READY` を渡す。DEEP_READY の定義を使う場所より前に移す)
- Test: `tests/event.test.js`

- [ ] **Step 1: テストを書く** — `exchange(s, EV, 'x-drops', now)` で drops +1・medals −300、3回で上限(4回目は同じ save)
- [ ] **Step 2: 失敗を確かめる** — `npm test` で該当テストが FAIL
- [ ] **Step 3: 実装**
- [ ] **Step 4: `npm test` が全部 PASS**

### Task 2: 塔の計算

**Files:**
- Create: `src/data/tower.js`, `src/game/tower.js`
- Modify: `src/game/save.js`(normalize で `tower: normalizeTower(raw.tower)`)
- Test: `tests/tower.test.js`

**Interfaces:**
- Produces:
  - `TOWER = { floors: 30, rewards: { drops: 1, bossDrops: 3, stones: 100 }, rules: { 5: 'one-ssr', 15: 'no-heal', 25: 'no-guard' }, bossEvery: 10, deepFrom: 10 }` (src/data/tower.js)
  - `floorOf(n) → { n, power, boss: boolean, rule: string|null, band: [number, number]|null, deep: { dmgUp, dmgDown, crit, mpStart, gauge } , reward: { drops, stones } }`
  - `buildTowerTeam(n) → Fighter[]`(src/battle/rng.js の `makeRng(seed)` を `n` を元にした種で作り `buildCpuTeam(floorOf(n).power, rng, { band })` を呼び、deep が 0 でなければ各 fighter に `deep` を付ける。同じ n なら毎回同じ)
  - `normalizeTower(raw) → { best: number, cleared: number[] }`
  - `canChallenge(save, n) → boolean`(1 ≤ n ≤ min(30, best+1))
  - `towerProblem(save, n, ids) → string`(編成なし・縛りに合わない・挑めない階なら理由。よければ '')
  - `settleTower(save, n, won) → { save, first: boolean, drops: number, stones: number }`(初勝利だけ報酬・best と cleared を更新。負け・2回目は save の塔の部分以外を変えない)

- [ ] **Step 1: テストを書く**
  - `floorOf(1..30).power` が狭義に増える・`floorOf(10).boss === true`・`floorOf(5).rule === 'one-ssr'`・`floorOf(9).deep` は全部 0、`floorOf(10).deep.dmgUp > 0`
  - 報酬の合計 `Σ floorOf(n).reward.drops === 36`
  - `buildTowerTeam(7)` を2回呼んで同じ charId と stats
  - `canChallenge(newSave(), 1) === true`・`canChallenge(newSave(), 2) === false`・best 30 で `canChallenge(s, 31) === false`
  - `settleTower(s, 1, true)` → drops +1・stones +100・first true、同じ save でもう一度 → first false・drops 変わらず。`settleTower(s, 1, false)` → 何も変わらない
  - `normalizeTower({ best: 'x', cleared: [3, 3, 0, 31, 'a'] })` → `{ best: 3, cleared: [3] }`(best は cleared の最大で直す)
  - `normalize({...})` を通っても tower が残る
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装** — power は 1階 = SR(限定でない)3人を Lv50・覚醒0 で育てきった戦闘力の平均×3、30階 = SSR 3人を Lv50・覚醒5 で育てきった戦闘力の平均×3 (buildCpuTeam は覚醒5・深層なしが上限なので、それより上の強さは deep の効果で出す)。間は等比で上げる。band は boss 階だけ `HARD_BAND`(src/game/cpu.js)、ほかは null。deep は 10階から、階が上がるほど各効果を R〜SSR の範囲で増やす(30階で各効果 SSR 相当)。boss 階は 1.5倍(上限は SSR×2)
- [ ] **Step 4: `npm test` が全部 PASS**

### Task 3: 塔の画面と入口

**Files:**
- Create: `src/ui/tower-screen.js`
- Modify: `index.html`(`#arena` に `arena-tower` の a-card、`<section id="tower" class="screen" hidden>`)、`src/main.js`(TITLES に tower: '深層の塔'、TAB_OF に tower: 'arena'、入口は DEEP_READY のときだけ表示、`startTower(n)`)、`ui.css`
- Modify: `src/ui/account-screen.js`(`spent` に「雫が増えた」も入れる: `b.drops !== a.drops`)
- Modify: `src/ui/deep-screen.js`(「高難度コンテンツで手に入ります」→「深層の塔で手に入ります」)
- Modify: `src/game/news.js`(index 1 に `2026-12-18-tower`、cat 'feature')、`tests/news.test.js`
- Test: `tests/tower.test.js`(画面のテストは不要。startTower の流れは Claude がブラウザで確かめる)

**Interfaces:**
- Consumes: Task 2 の全部
- Produces: `openTower({ getSave, onChallenge(n), onTeams })`

- [ ] **Step 1: 画面** — 階の一覧(30行。勝った階は「済」、挑める階は明るく、ほかは暗い)と、選んだ階の詳細(相手3人の顔と戦闘力の合計・縛り・初勝利の報酬・「挑む」ボタン・理由の文)。今の編成の顔と「編成を変える」。CPU 戦の画面(#practice)の作りとクラスを流用し、スマホ横(高さ 290px)で「挑む」が見えること
- [ ] **Step 2: startTower(n)** — startPractice と同じく `busyElsewhere`・`beginMatch(ids, 'tower')`(戦績に入れないため)・`runCpuBattle({ state: createBattle(mine, buildTowerTeam(n)), smart: 1, back: 'tower', leaveLabel: '塔にもどる', retry: () => startTower(n) })`。onEnd: `applyOutcome`(src/game/outcome.js)で stoneMult 0(中断の印を片付けるだけ)→ `settleTower` → 結果の1行(「7階 初勝利！深層の雫 +1・星片 +100」/「7階 勝利(報酬は初勝利のときだけ)」/「負け」)。records には入れない。onSurrender も同じ(負け扱い)
- [ ] **Step 3: お知らせ** — 「深層の塔が登場」: 30階・初めて勝った階で深層の雫(10階ごとのボスは3個)・5/15/25階は縛り・勝った階にも挑めるが報酬は初勝利だけ・イベント交換所でも雫を交換できる(1個 300 メダル・3個まで)
- [ ] **Step 4: `npm test` が全部 PASS**

### Task 4: 確認とコミット(Claude)
- [ ] Codex の差分を読む・`python scripts/make-importmap.py` の前に版の印を上げる・`npm test`
- [ ] ブラウザ: 塔の画面(640×380)・1階に勝って雫が増える・30階の表示
- [ ] `codex exec review --uncommitted` → 指摘を確かめて直す → コミット → push
