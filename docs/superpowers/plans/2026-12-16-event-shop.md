# イベント戦・限定キャラ・ショップ 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 飴で見た目を買うショップ(称号・背景・プレイマット)を main に出し、イベント(強敵レイド・限定キャラ・ミッション・交換所)とボイス・コスチュームを素材待ちのブランチに用意する。

**Architecture:** 品目・イベントの表は `data`、買う/使う・強敵・精算は `game`(DOM なし・`now` と `rng` は引数)、画面は `ui`、つなぎは `main.js`。バトルエンジンは `createBattle` の省略できる `opts` だけ足し、省略時の挙動はゴールデンテストで不変を確かめる。

**Tech Stack:** 素の ES モジュール・`node --test`・npm 依存なし。

**Spec:** `docs/superpowers/specs/2026-12-16-event-shop-design.md`

## Global Constraints
- 層の向き `data ← battle ← game ← net ← ui ← main.js`(ADR 0001、`tests/imports.test.js`)
- セーブは `SAVE_VERSION` を上げない。新しい項目は `normalize` で整え、知らない項目は消さない
- 既存のゴールデン(`tests/golden/*.json`)は変えない
- 飴ショップの品目は勝敗に影響しない(ステータス・戦闘力が変わらない)
- 開催期間 5日間、交換所は終了後 3日間だけ延長。日本時間で切り替え(`Date.UTC(..., 15)` 方式)
- push 前: お知らせ(`src/game/news.js`)を足す・版の印(`index.html` の `?v=`)を上げて `python scripts/make-importmap.py`
- 素材の要るもの(イベント一式・ボイス・コスチューム・称号のフレンド表示)はブランチ `event-w1` に置き、push しない(spec §16)

## Review Focus
1. **古いセーブ・壊れた `cosmetics`/`events`**(配列でない・知らない id・負の数): 空の状態に落ちて画面が止まらない → Task 1・5 のテスト
2. **持っていない品目を使う(セーブ書き換え・別タブ)**: 使えず、表示は標準 → Task 1 のテスト
3. **飴がちょうど値段と同じ / 1足りない**: 同じなら買えて 0 になる・足りなければ同じ save → Task 1 のテスト
4. **強敵戦の途中で閉じる**: ダメージ・メダルが入らず、次に開いたとき負けの記録も付かない → Task 7(`pendingMatch` を使わない)
5. **イベント終了の境目**(終了ちょうど・交換所の延長の最後の1分): 終了時刻ちょうどで挑戦不可・交換可、延長の終わりちょうどで交換不可 → Task 5 のテスト

---

## 第1部: main に出すもの(飴ショップ)

### Task 1: 品目の表と、買う・使う(game)

**Files:**
- Create: `src/data/cosmetics.js`, `src/game/shop.js`, `tests/shop.test.js`
- Modify: `src/game/save.js`(`newSave`・`normalize` に `cosmetics`)

**Interfaces:**
- Produces:
  - `COSMETICS: { [id]: { kind: 'title'|'bg'|'mat'|'voice'|'costume', name, price, ready?: boolean, text?, css?, friend?, charId?, source?: 'candy'|'event' } }`、`COSMETIC_KINDS = ['title','bg','mat','voice','costume']`
  - `normalizeCosmetics(raw) -> { owned: string[], equip: { title, bg, mat } }`(`equip` の値は持っている同じ種類の id か `''`)
  - `shopItems(kind) -> id[]`(`ready !== false` かつ `source !== 'event'`)
  - `buyCosmetic(save, id) -> save`(買えなければ同じ save を返す)
  - `equipCosmetic(save, kind, id|'') -> save`、`equipped(save, kind) -> id|''`

- [ ] **Step 1: 失敗するテスト** `tests/shop.test.js`
  - `newSave().cosmetics` が `{ owned: [], equip: { title: '', bg: '', mat: '' } }`
  - 飴 300 で値段 300 の背景を買う → 飴 0・`owned` に入る / 飴 299 → 同じ save(`===`)
  - 同じ品目を2回買えない(2回目は同じ save)・知らない id・`ready: false`・`source: 'event'` は買えない
  - 持っていない品目は `equipCosmetic` しても変わらない。`''` で外せる。種類違い(称号を bg に)は変わらない
  - `normalize({ ...newSave(), cosmetics: { owned: 'x', equip: { bg: 'nope' } } }).cosmetics` が空の形
  - `normalize` は知らない品目 id を `owned` から消さない(新しい版のデータを古い版で書き戻しても消えない)が、`equip` は今の版が知っている id だけ
  - どの品目を買って使っても `powerOf`(既存)の値が変わらない(称号・背景・プレイマット各1つで確かめる)
- [ ] **Step 2: 実行して失敗を確かめる** `node --test tests/shop.test.js` → FAIL(モジュールが無い)
- [ ] **Step 3: 実装** 品目(spec §8.2 の数): 称号15(50〜150 飴)・背景4(300)・プレイマット4(300)。背景・プレイマットは `css` に CSS の値(`background` に入るグラデーション)を持つ。称号の文言は友人ネタ+汎用(例:「コーヒー中毒」「電車オタク」「ハットトリッカー」「ピクルス職人」「飴の亡者」)
- [ ] **Step 4: `npm test` が全部 PASS**
- [ ] **Step 5: Commit** `ショップ: 見た目の品目と、飴で買う・使う`

### Task 2: ショップ画面と入口

**Files:**
- Create: `src/ui/shop-screen.js`
- Modify: `index.html`(`<section id="shop">`・ホームの `.h-sub` に「ショップ」・メニューの `.m-row` に「ショップ」)、`src/main.js`(`TITLES.shop = 'ショップ'`、`TAB_OF.shop = 'home'`、開く処理)、`ui.css`

**Interfaces:**
- Consumes: Task 1 の `COSMETICS`・`shopItems`・`buyCosmetic`・`equipCosmetic`・`equipped`
- Produces: `openShop({ show, getSave, setSave, audio, setBack, onBack, tab? })`

- [ ] **Step 1:** 画面: 左に種類のタブ(称号・背景・プレイマット。品目が0の種類は出さない)、右に品目の札(見本・名前・値段 or「持っている」「使用中」)。札を押すと `openModal` で「○○ を N 飴で買いますか？」/ 持っていれば「使う」「外す」。飴が足りないと「飴が足りません(あと N)」で買うボタンなし。上の帯の戻る矢印で開いた所へ戻る
- [ ] **Step 2:** 見本: 背景・プレイマットは札に `css` をそのまま `background` に、称号は文字
- [ ] **Step 3: ブラウザで確かめる**(844×390 と 667×320): ホーム→ショップ→買う→使う→戻る。飴が減って上の帯の数も変わる
- [ ] **Step 4: Commit** `ショップ: 画面とホーム・メニューの入口`

### Task 3: 見た目を反映する

**Files:**
- Modify: `src/main.js`(ホーム表示時に `#home` の `style.background`、バトル開始時に `#battle` の背景)、`src/ui/profile-screen.js`(`profileBadge(p, rank, title?)`・プロフィール画面に称号)、`src/main.js` の持ち物(買った見た目の数)
- Test: `tests/shop.test.js` に `cosmeticStyle(save, kind) -> string`(使っていなければ `''`)

- [ ] **Step 1: 失敗するテスト** `cosmeticStyle` が、使っている背景の `css` を返す・外したら `''`
- [ ] **Step 2: 実装** `cosmeticStyle` を `game/shop.js` に。`#home` は CSS 変数 `--home-bg` を入れ、`ui.css` の `#home` に `background: var(--home-bg, none)`。バトルは `#battle` の `style.background` を `cosmeticStyle(save,'mat') || ''`(オンライン対戦も自分の画面だけ)。称号はホームの上の帯の札(ランクの下)とプロフィール画面(名前の下)に出す
- [ ] **Step 3: `npm test` PASS、ブラウザで確認**(背景・プレイマット・称号の表示、外すと元に戻る、開き直しても残る)
- [ ] **Step 4: Commit** `ショップ: 背景・プレイマット・称号を画面に反映`

### Task 4: ルールブック・お知らせ・push

**Files:** `src/ui/rulebook.js`(章「ショップ」: 品目の種類と値段の範囲・勝敗に影響しない)、`src/game/news.js`(`2026-12-16-shop`, cat `feature`)、`tests/rulebook.test.js`・`tests/news.test.js`、`index.html`(版 `20261216d`)

- [ ] **Step 1:** テストを足す(ルールブックに shop の章・お知らせの先頭が `2026-12-16-shop`)→ 実装 → `npm test` PASS
- [ ] **Step 2:** コードレビュー(`code-review` medium)、指摘を直す
- [ ] **Step 3:** 版の印 → `python scripts/make-importmap.py` → Commit → `git push origin main` → Pages の版を確認

---

## 第2部: ブランチ `event-w1`(push しない)

### Task 5: イベントの表と game/event.js

**Files:**
- Create: `src/data/events.js`, `src/game/event.js`, `tests/event.test.js`
- Modify: `src/game/save.js`(`events` を `normalizeEvents` で)

**Interfaces:**
- Produces:
  - `EVENTS = [{ id: 'w1', name: 'ウィンターカップ', start: null|ms, days: 5, shopDays: 3, boss: 'boss-w1', bossScale: { hp: 1.25, atk: 1.06, def: 1.06 }, bossHp: 6000, maxTurns: 10, medalPer: 100, killBonus: 30, boost: { 'sugai-ssr-w1': 0.5, 'kinpara-sr-w1': 0.3 }, boostPerAwaken: 0.05, firstKill: lv => ({ medals: lv*20, stones: lv % 5 === 0 && lv <= 20 ? 100 : 0 }), missions: [...], exchange: [...] }]`(`start: null` は未定 = 開催しない)
  - `eventState(now) -> { ev, phase: 'open'|'shop'|'closed' } | null`(開催中・交換だけ・どれも無し)
  - `normalizeEvents(raw) -> { [evId]: { medals, boss: { lv, hp|null }, attempts, damage, kills, withLimited, gachaPulls, claimed: [], bought: {}, firstKills: [] } }`
  - `bossFighter(ev, lv) -> Fighter`(`stats` を Lv で伸ばした値、`level: lv`)
  - `bossHpLeft(save, ev) -> number`(`boss.hp` が null なら満タン)
  - `medalsFor(ev, damage, killed, fighters) -> { base, bonusPct, total }`
  - `settleAttempt(save, ev, { damage, killed, fighters }) -> { save, medals, firstKill }`(Lv・残り HP・回数・累計・特効を更新)
  - `missionStatus(save, ev) -> [{ id, text, done, claimed, reward }]`、`claimMission(save, ev, id) -> save`、`claimAll(save, ev) -> { save, count }`
  - `exchangeItems(save, ev) -> [{ id, name, price, left }]`、`exchange(save, ev, id, now) -> save`(交換所が開いていない・足りない・上限なら同じ save。キャラ本体は持っていれば覚醒石 +1)
- [ ] **Step 1: 失敗するテスト**(Review Focus 1・5 を含む): 期間の境目、壊れた `events`、Lv1 で 6000 を削って 4000 残す → 次は 4000 から、撃破で Lv2・満タン、特効 +50%/+30%/覚醒で +5%ずつ、メダル = floor(damage/100)、初撃破は Lv ごとに1回、ミッションの二重受け取り不可、交換の上限、延長期間は交換可・挑戦不可
- [ ] **Step 2〜4:** 実装 → `npm test` PASS
- [ ] **Step 5: Commit** `イベント: 期間・強敵・メダル・ミッション・交換所の計算`

### Task 6: バトルエンジンの opts(強敵戦)

**Files:** `src/battle/state.js`(`createBattle(teamA, teamB, opts = {})`、Fighter の `hp`)、`src/battle/turn.js`(`state.lastTurn ?? BALANCE.lastTurn`、`state.raid` なら判定なしで `winner: 'B'` と `{ type: 'timeUp' }`)、`src/ui/log.js`・`src/ui/timeline.js`(`timeUp` の1行「時間切れ!」)、`tests/raid.test.js`

- [ ] **Step 1: 失敗するテスト**: `hp: 100` の Fighter は HP 100・最大 `stats.hp` で始まる / `opts.lastTurn: 2` で2ターン目の終わりに終わる / `raid: true` なら `judge` が出ず `winner: 'B'`・`timeUp` / 強敵が倒れたら `winner: 'A'` / opts 無しはゴールデンと一致(`tests/golden.test.js` が通る)
- [ ] **Step 2〜4:** 実装 → `npm test` PASS(ゴールデン不変)
- [ ] **Step 5: Commit** `バトル: 強敵戦のための opts(最終ターン・判定なし・開始時の HP)`

### Task 7: 限定キャラ・強敵・限定ガチャ

**Files:** `src/data/characters.js`(`variant`・`limited` を足せる形、限定2体・強敵1体)、`src/game/gacha.js`(`ofRank` から `limited` を除く、`banners(now)` にイベント中だけ `{ id: 'limited', pickup: 'sugai-ssr-w1', srPickup: 'kinpara-sr-w1' }`、`rollOne` に `srPickup`(SR の 30%)、`rateTable(pickup, srPickup)`)、`src/game/cpu.js`(`pickTeam` から `limited` を除く)、`src/net/protocol.js`(`PROTOCOL = 8`)、表示に二つ名(`ui/char-detail.js`・`roster-screen.js`・`gacha-screen.js`)、`tests/limited.test.js`、`scripts/balance-sim.mjs` で勝率

- [ ] **Step 1: 失敗するテスト**: id が `sugai-ssr-w1`/`kinpara-sr-w1`、恒常・通常ピックアップの `rateTable` に出ない、限定ガチャの割合(SSR の半分・SR の3割)、`banners` は期間外に限定ガチャなし、CPU のランダムな3人に出ない(乱数を何通りか回す)、`teamError` で すがい SSR と限定すがいは同じ編成に入れない、`knownFighter` は限定を通し強敵を通さない
- [ ] **Step 2〜4:** 実装 → `npm test` PASS → `node scripts/balance-sim.mjs` で限定2体の勝率が SSR 51〜67%・SR 32〜47% に入るか見る(外れたら技の威力を直す)
- [ ] **Step 5: Commit** `限定キャラ(すがい SSR・きんぱら SR)・強敵・限定ガチャ。通信の版を8に`

### Task 8: イベント画面・強敵戦をつなぐ

**Files:** `src/ui/event-screen.js`、`index.html`(`#event` の中身・タブの「開催中」)、`src/main.js`(`drawEvent` を差し替え、`startRaid` は `runCpuBattle` を使い `beginMatch` は呼ばない、`onEnd`/`onSurrender` で `settleAttempt`)、`ui.css`(強敵の札を大きく)、`scripts/raid-calibrate.mjs`(spec §4.3 の目標で強敵の HP を測る)

- [ ] **Step 1:** 画面: 左に強敵の絵・Lv・残り HP のバー、右に「強敵に挑む」・メダル・残り時間、下に「ミッション」「交換所」(交換所はショップの「交換所」タブを開く)。期間外は「次のイベントをお楽しみに」
- [ ] **Step 2:** 結果の1行: 「与えたダメージ N・メダル +M(特効 +X%)」「撃破! 強敵が Lv n に」
- [ ] **Step 3:** `node scripts/raid-calibrate.mjs` で Lv1 2回・Lv5 3〜4回・Lv10 6回以上になるよう `bossHp`・倍率を直す
- [ ] **Step 4:** ブラウザで: 挑む→時間切れ→続きの HP から→撃破→Lv2。途中で閉じても何も入らない
- [ ] **Step 5: Commit** `イベント: 画面・強敵戦・ミッション・交換所をつなぐ`

### Task 9: ボイス・コスチューム・称号のフレンド表示

**Files:** `src/data/cosmetics.js`(ボイス9品 `ready: false`・コスチュームの枠)、`src/game/home.js`(追加セリフ `HOME_LINES_EXTRA`・持っていればセリフに混ぜる)、`docs/voice/home-lines.md`(6〜10本目)、`src/ui/portrait.js`(`costume` があれば `assets/chars/<costume>.jpg`)、`src/net/firebase.js` と `firestore.rules`(`pub.title`)、テスト

- [ ] Step 1〜4: テスト(持っていないボイスのセリフは出ない・コスチュームを使うとその画像の道・`ready: false` は売り場に出ない)→ 実装 → PASS
- [ ] Step 5: Commit `ショップ: ボイス・コスチューム・称号のフレンド表示(素材待ち)`

### Task 10: ルールブック・お知らせ・素材の依頼

- [ ] ルールブックに「イベント」章、お知らせ(cat `event`)を用意(開始日を入れるのは公開時)
- [ ] Vault の `00_Inbox` に素材の依頼(限定2体・強敵の絵のプロンプト、ボイスのセリフ表)
- [ ] Commit `イベント: ルールブック・お知らせの下書き`。push しない
