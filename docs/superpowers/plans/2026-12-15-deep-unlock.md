# 深層解放とおまかせ振り分け Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 育成画面に「おまかせ」を出し、深層解放の計算・保存・戦闘・ずる判定・画面を、`DEEP_READY=false` で隠したまま入れる。

**Architecture:** 計算は DOM なしの `src/game/deep.js`(数値は `src/data/deep.js`)。ステータス%は `growth.statsOf` に、特別な効果は fighter の `deep` から `battle/state.js` の unit に載せて damage/effects で使う。画面は `src/ui/deep-screen.js`(新しい screen `#deep`)、キャラ画面のボタンから開く。

**Tech Stack:** vanilla JS ES modules、node:test(`npm test`)、ビルドなし。

**Spec:** `docs/superpowers/specs/2026-12-15-deep-unlock-design.md`

## Global Constraints
- 費用: 普通のマス 解放=雫1・引き直し=飴200 / 特別なマス 解放=雫3・引き直し=飴300。マスは 10 個(0〜7 普通、8〜9 特別)。順番なしでどれでも解放できる。
- くじ: R 0.65 / SR 0.25 / SSR 0.10。普通 = 全ステータス R 1.5% / SR 2.5% / SSR 4%。特別 = 種類を均等に、値は表(与ダメ +3/5/8%、被ダメ -3/5/8%、会心率 +3/5/8%、開始MP +10/20/30%、ゲージ +10/20/30%)。
- `DEEP_READY=false` の間: 深層の画面・ボタンを出さない。通信の版は 6 のまま。CPU は深層なし。
- 見た目はネオン調(ui.css の n- 部品)。参考ゲームの見た目に似せない。
- 文言は日本語。コミットは日本語で、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。

## Review Focus
1. 深層を持たないキャラの fighter・防衛編成・戦闘力が、今と1ビットも変わらない(オンライン相手が古い版でも遊べる)。
2. まとめて引くが、条件に合ったら必ず止まり、飴が足りなくなったらそこで止まる(飴がマイナスにならない)。
3. 壊れた/古いセーブの `deep`・`drops` を読んでも落ちない(長さ違い・知らない rank・数値以外)。
4. 深層ありのステータスが、ずる判定(`knownFighter`)ではじかれない。深層の最大を超える値ははじかれる。
5. 会心率は上限 0.5 の後に足す・開始 MP は最大を超えない。

---

### Task 1: おまかせ振り分け

**Files:** Modify `src/game/growth.js`, `src/ui/roster-screen.js`, `src/game/news.js`; Test `tests/growth.test.js`

**Interfaces:** Produces `autoAssign(save, id) -> save`(残りポイントを1つずつ、`STAT_VALUE[k] * GROWTH.perPoint[k]` が最大で上限に達していないステータスへ。同じなら STAT_KEYS の順。振れなければ同じ save を返す)

- [ ] Step 1: tests — `autoAssign spends all left points without touching assigned ones`(Lv10 のキャラに atk 2 を手で振ってから → pointsLeft 0、atk ≥ 2、他の手振り値は減らない)/ `autoAssign skips capped stats`(上限まで振れる状態で上限を超えない: 各 k で rawStat ≤ capOf)/ `autoAssign returns same save when no points`。
- [ ] Step 2: `npm test` → FAIL(autoAssign is not a function)
- [ ] Step 3: 実装。roster-screen の「振り直し」の隣に「おまかせ」ボタン(残り 0 のとき disabled)。news の先頭に 1 件(id `2026-12-15-auto`、「育成画面に『おまかせ』ボタン…」)。
- [ ] Step 4: `npm test` → PASS
- [ ] Step 5: commit「おまかせ振り分け」

### Task 2: 深層解放の計算と保存

**Files:** Create `src/data/deep.js`, `src/game/deep.js`; Modify `src/game/save.js`, `src/game/growth.js`; Test `tests/deep.test.js`, `tests/save.test.js`

**Interfaces:**
- `src/data/deep.js`: `DEEP = { slots: 10, special: [8, 9], rates: { R: .65, SR: .25, SSR: .10 }, cost: { normal: { unlock: 1, reroll: 200 }, special: { unlock: 3, reroll: 300 } }, statPct: { R: .015, SR: .025, SSR: .04 }, kinds: { dmgUp: {R:.03,SR:.05,SSR:.08}, dmgDown: {...}, crit: {...}, mpStart: {R:.1,SR:.2,SSR:.3}, gauge: {...} } }`
- `src/game/deep.js`:
  - `deepOf(own) -> Array(10)` 各要素 `null | { rank, kind? }`(壊れた要素は null)
  - `isSpecial(slot) -> boolean`
  - `rollTile(rng, slot) -> { rank, kind? }`(乱数はレアリティ → 種類の順)
  - `deepStatPct(own) -> number`(普通のマスの合計)
  - `deepEffects(own) -> { dmgUp, dmgDown, crit, mpStart, gauge }`(特別なマスの合計。無ければ全部 0)
  - `unlockTile(save, id, slot, rng) -> save`(未解放・雫が足りるときだけ。雫を引く)
  - `rerollTile(save, id, slot, rng) -> save`(解放済み・飴が足りるときだけ)
  - `rerollUntil(save, id, slot, rng, { ranks: string[], kinds: string[], max }) -> { save, tries, hit }`(飴が足りる間、最大 max 回。条件 = rank ∈ ranks かつ(普通のマス or kind ∈ kinds))
  - `DEEP_MAX_PCT = 8 * statPct.SSR`
- `save.js`: `drops`(雫)を `intIn(…,0)` で読む。`newSave` に `drops: 0`。roster の `deep` は normalizeOwned で `deepOf` に通す(未解放だけなら項目を作らない: 古い形を保つ)。
- `growth.statsOf`: `mul = 1 + awakenBonus*awaken + deepStatPct(own)`。`maxStatsWithDeep(charId)` を追加(`maxStatsOf` は変えない)。

- [ ] Step 1: tests — rollTile の分布(固定 rng で R/SR/SSR の境界 0.65/0.90)、特別なマスだけ kind が付く / unlock は雫を引き・足りなければ同じ save / reroll は飴 200(特別 300)を引く / rerollUntil: 条件に合ったら止まる・飴が尽きたら止まる(飴が負にならない)・max 回で止まる / deepOf が壊れたデータ(長さ違い・`{rank:'X'}`・数値)を null にする / statsOf に深層%が乗る(全部 SSR で覚醒0の値 ×1.32 ±1)/ save の drops 既定 0・壊れた値は 0。
- [ ] Step 2: FAIL を確かめる
- [ ] Step 3: 実装
- [ ] Step 4: `npm test` → PASS
- [ ] Step 5: commit「深層解放の計算と保存」

### Task 3: 特別な効果を戦闘に・ずる判定と戦闘力

**Files:** Modify `src/game/teams.js`, `src/battle/state.js`, `src/battle/damage.js`, `src/battle/effects.js`, `src/net/host.js`, `src/game/friends.js`, `src/game/power.js`; Test `tests/deep.test.js`, `tests/host.test.js`, `tests/damage.test.js`

**Interfaces:**
- `fightersOf`: 深層の効果が全部 0 なら今と同じ形。0 でないものがあるときだけ `deep: { …0でない値だけ }` を足す。`defenseOf` も `deep` があれば載せる。
- `makeUnit`: `unit.deep = { dmgUp, dmgDown, crit, mpStart, gauge }`(f.deep の数値で、無ければ 0)。開始 MP = `floor(mp * min(1, mpStart + deep.mpStart))`。
- `calcDamage`: 会心率 = `min(critMax, foc*critPerFocus) + attacker.deep.crit`。ダメージに `(1 + attacker.deep.dmgUp) * (1 - defender.deep.dmgDown)` を最後に掛ける。
- `addGauge`: 量に `(1 + unit.deep.gauge)` を掛け、端数は切り捨て(deep.gauge が 0 なら今と同じ値)。
- `knownFighter`: ステータスは `maxStatsWithDeep` と比べる。`f.deep` があれば各値が数値・0 以上・`2 * DEEP.kinds[k].SSR` 以下、知らないキーははじく。
- `powerOfStats(charId, stats, deep?)`: deep の各値 × 仮の係数(`DEEP_POWER = { dmgUp: 1500, dmgDown: 1200, crit: 800, mpStart: 200, gauge: 300 }` を data/deep.js に、1.0 あたりの戦闘力)を足す。`powerOf(charId, own)` は `deepEffects(own)` を渡す。

- [ ] Step 1: tests — 深層なしの fightersOf/defenseOf/powerOf が今と同じ(deep キーなし)/ 与ダメ+8% でダメージが 1.08 倍(会心なし・乱数固定)/ 被ダメ / 会心率が 0.5 の上に足される(foc を上限超えにして、rng 0.55 で会心)/ 開始 MP の上限 / ゲージ倍率 / knownFighter: 深層 SSR 全部のステータスを通す・それを超えるとはじく・deep の値が大きすぎるとはじく。
- [ ] Step 2: FAIL
- [ ] Step 3: 実装
- [ ] Step 4: `npm test` → PASS(既存の simulation/power テストも)
- [ ] Step 5: commit「深層解放の効果を戦闘・ずる判定・戦闘力に」

### Task 4: 深層解放の画面(隠した状態で)

**Files:** Create `src/ui/deep-screen.js`; Modify `index.html`, `src/main.js`, `src/ui/roster-screen.js`, `ui.css`; Test: ブラウザで確認(DEEP_READY を一時的に true にして)

**Interfaces:** `createDeep({ show, getSave, setSave, audio }) -> { open(charId) }`。main.js に `const DEEP_READY = false;`、roster-screen に `onDeep` を渡し、DEEP_READY のときだけ「深層解放」ボタンを出す。

- [ ] 画面: 上に「深層解放」・解放 n/10・雫と飴の手持ち。左に中央のキャラの絵と周りに 10 マス(円形配置、特別な 2 つはひし形で色違い、解放済みはレアリティの色で光る)。右の欄: 選んだマスの「解放内容」(効果・レアリティ)、必要なもの(手持ち → 後)、ボタン「解放する」/「引き直す」/「まとめて引く」/「くじの中身」。もどるでキャラ画面へ。
- [ ] 引き直し前、今のマスが SR 以上なら確認のポップアップ(openModal)。
- [ ] まとめて引く: ポップアップでレアリティ(R/SR/SSR)と効果の種類(特別なマスのとき)のチェック、最大回数(− / + / 最大、最大は飴で引ける回数)、使う飴の見込み。OK で rerollUntil、結果を「n 回引いて SSR 与ダメージアップ +8%」のように出す。
- [ ] くじの中身: レアリティの確率と、マスの種類ごとの効果と値の表。
- [ ] 844×390・568×320 で収まることを確かめる。DEEP_READY を false に戻して、ボタンが出ないことを確かめる。
- [ ] commit「深層解放の画面(公開まで隠す)」

### Task 5: 公開の時のメモ
- [ ] spec の末尾に「公開するときにやること」: DEEP_READY=true、PROTOCOL 7、雫の入手、ルールブックとお知らせ、戦闘力の目盛りの測り直し。commit。
