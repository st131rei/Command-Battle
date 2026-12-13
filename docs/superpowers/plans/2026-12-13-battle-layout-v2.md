# バトル画面の配置 v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 相手は左上・味方は右下の小さな札(札1)、技は右上 2×2、大きな絵は味方=左下・相手=右上にし、先制の知らせを再生から外す。

**Architecture:** 純粋関数(`badgesOf`・`buildTimeline`)はテストで固め、配置は `battle-screen.js` の札の作りと `style.css` の位置だけ直してブラウザで目視確認する。

**Tech Stack:** 素の HTML/CSS/JS、`node --test`

**Spec:** `docs/superpowers/specs/2026-12-13-battle-layout-v2-design.md`

## Global Constraints
- 位置は spec の cqw/cqh の値(相手 left 1.5/top 11/幅 54/高さ 28、味方 right 1.5/bottom 3/幅 54/高さ 28)
- 相手の選んだ技はどこにも出さない
- 詳細画面の特性の説明・演出・テンポは変えない

## Review Focus
1. 844×390 で札の名前・数字がはみ出さない(目視、Task 2)
2. 技ボタン・選択完了が味方の大きな絵や札と重なって押せないことがない(目視、Task 2)
3. 相手の札の「選んだ技」の行が空のまま(目視、Task 2)

---

### Task 1: 状態マークに残りターン、先制の知らせを再生から外す

**Files:** Modify `src/ui/timeline.js` / Test `tests/timeline.test.js`

**Interfaces:**
- Produces: `badgesOf(unit) → string[]` の各要素に残りターン(例 `'攻↑2'`, `'防↓1'`, `'毒3'`)。同じステータスの mod が複数あれば今どおり1つずつ
- `buildTimeline` は `{ type: 'trait', trait: 'firstStrike' }` を beat にしない

- [ ] **Step 1: テストを書き換える**
```js
assert.deepEqual(badgesOf({ mods: [{ stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'def', mult: 0.7, turns: 1 }], status: { poison: 3 } }), ['攻↑2', '防↓1', '毒3']);
test('先制の知らせは beat にしない、毒無効・反撃の知らせは残す', () => {
  const b = buildTimeline([{ type: 'trait', unit: 'A0', trait: 'firstStrike' }, { type: 'trait', unit: 'B0', trait: 'poisonImmune' }, { type: 'trait', unit: 'B0', trait: 'counterChance' }], s, 'A');
  assert.equal(b.length, 2);
});
```
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** 実装。battle-screen.js の色分け(`b.includes('↓') || b === '毒'`)を `b.includes('↓') || b.startsWith('毒')` に
- [ ] **Step 4:** `npm test` → PASS、コミット

### Task 2: 配置 A と札 1

**Files:** Modify `src/ui/battle-screen.js`、`style.css`

- [ ] **Step 1: 札**: 右の列を上から `name`(名前 + `Lv{n}`)/ `badges`(状態マーク、右の列の中で static)/ `pick`(味方は選んだ技、相手は空で高さだけ保つ)/ HP / MP / gauge。顔の上の `.lv` と絶対配置の `.badges` をやめる
- [ ] **Step 2: 位置**: spec の値で `.enemies` `.allies`。`.skills` は right 1.5 / top 11 / 幅 41 / 高さ 28 の 2×2、`.done` は right 1.5 / top 41 / 幅 41 / 高さ 11。`.line` は left 1.5 / top 41 / 幅 54。`.hero` は既定(味方)を left 0 / bottom 0 / 幅 40 / 高さ 62、`.hero.enemy` は right 0 / top 0 / left auto / bottom auto。選択中は薄く(今どおり)
- [ ] **Step 3: 目視確認**: 844×390 で選択中・再生中(相手・味方の行動)・長押しを確認
- [ ] **Step 4:** `npm test` → PASS、コミット
