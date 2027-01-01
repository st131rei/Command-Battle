# ステータスの効き目の見直し Implementation Plan

> **For agentic workers:** 実装は Codex に任せ、Claude が差分を見てコミットする(ユーザーの運用)。Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 防御・集中・HP に振る価値を攻撃に近づけ、相手によって正解の振り方が変わるようにする。

**Architecture:** 防御の式の定数を `BALANCE.defK` に出して下げ、`damageScale` で全体のダメージを戻す。集中は `critPerFocus`・`critMultiplier` を上げる。HP は `GROWTH.perPoint.hp`。数字は新しい測定スクリプトで測りながら決める。

**Tech Stack:** 素の ES モジュール、`node --test`

**Spec:** `docs/superpowers/specs/2027-01-01-stat-balance-design.md`

## Global Constraints
- 攻撃の式は変えない。攻撃を下げるのは、測ってまだ飛び抜けているときに少しだけ
- 会心で防御を無視する仕組みは入れない。会心倍率は一律のまま
- `critMax` 0.5 はそのまま。素早さ・MP は触らない
- `src/data/power.js` と `src/data/meta-teams.js` は手で直さない(スクリプトで書き出す)
- 乱数の消費順(会心判定 → 乱数幅)は変えない

## Review Focus
- レイドのボス(HP 4500・防御110 など): 防御の式が変わると与えるダメージが変わる → ボスの倒れる早さが大きく変わらないこと(Task 3 で測る)
- 発勁(防御無視): defK を下げると、防御無視の得が大きくなる → 発勁持ちが飛び抜けないこと(Task 3 の meta-teams で見る)
- 逆鱗モード・加護などの被ダメ倍率: 掛け算の順は変えない(既存テスト)
- 試合の長さ: 平均ターン数が今と大きく変わらない(サドンデスに入る割合が変わるとバランスが崩れる)
- ゴールデンテスト: 数値が変わるので作り直す。作り直した差分がダメージの数字だけであること

---

### Task 1: 防御の定数を出す(挙動は変えない)

**Files:**
- Modify: `src/data/balance.js`(`defK: 100` を足す)
- Modify: `src/battle/damage.js:17`(`100 / (100 + def)` → `BALANCE.defK / (BALANCE.defK + def)`)
- Test: `tests/damage.test.js`

- [ ] defK を 200 にすると、防御100の相手へのダメージが defK 100 のときの (200/300)/(100/200) 倍になるテストを書く(テスト内で BALANCE.defK を書き換えて戻す)
- [ ] 実装し、`npm test` が全部通る(挙動は同じなのでゴールデンも通る)
- [ ] コミット

### Task 2: 測るスクリプト

**Files:**
- Create: `scripts/stat-value.mjs`

- [ ] `node scripts/stat-value.mjs [試合数]` で次を出す:
  - 1ポイントあたりの価値(ステータスごと): 同じチーム同士で、片方の全員だけそのステータスに 20 ポイント振ったときの勝率 → レーティングの増え ÷ 20。攻撃を 1 とした比も出す
  - 振り方の型どうしの勝率表: Lv30 相当(87 ポイント)を 攻撃のみ / 防御のみ / 集中のみ / HP のみ / おまかせ(cpu.js の autoOwn) に振ったチーム同士の総当たり。上限(capOf)を超えた分は次の型の重みで振る
  - 平均ターン数とサドンデス(10ターン以降)に入った割合
- [ ] 今の数字で一度動かし、結果を `lab/stat-value-before.txt` に残す
- [ ] コミット(スクリプトのみ)

### Task 3: 数字を決める

**Files:**
- Modify: `src/data/balance.js`(`defK`・`damageScale`・`critPerFocus`・`critMultiplier`)
- Modify: `src/game/growth.js`(`GROWTH.perPoint.hp`)

- [ ] 出発点: defK 60、critPerFocus 1/250、critMultiplier 1.8。damageScale は平均ターン数が今と同じくらいになるよう合わせる
- [ ] stat-value.mjs で測って調整を繰り返す。合格: 防御・集中・HP の1ポイントの価値が攻撃の 0.75 以上 / 型の勝率表で、全部の型に勝つ型がない / 平均ターン数が今の ±10% 以内
- [ ] レイドのボスが倒れるまでの平均ターンを前後で比べる(テストか一時スクリプト)
- [ ] ゴールデンテストを作り直し、`npm test` が全部通る
- [ ] コミット

### Task 4: 測り直しとお知らせ

- [ ] `node scripts/power-calibrate.mjs`・`node scripts/meta-teams.mjs` を流して書き出す
- [ ] `src/game/news.js` にお知らせ(防御・集中・HP が強くなった。振り直しは無料)。説明の括弧書きは入れない
- [ ] 版の印を `20270101c` に(index.html の `?v=` をすべて)
- [ ] `npm test` が通る。コミット、dev に push
