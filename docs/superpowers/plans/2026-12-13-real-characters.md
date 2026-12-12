# 友人9人のキャラデータ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 友人9人(SR・SSR 計18体)と友情技を入れ、ガチャ・育成・編成・対戦がそのキャラで遊べ、声が鳴る(WBS 9。イラストは届きしだい置くだけで反映)。

**Architecture:** バトル計算に3つ足す(属性の撤去・回復の技・技の追加効果 `also`)。追加は小さく、既存の `applySkill` の分岐と `also` の再帰で済ませる。キャラは `src/data/characters.js` に入れ、テスト用の仮キャラ(p1〜p3)は `hidden: true` にしてガチャ・練習の相手から外す(既存テストはそのまま使う)。

**Tech Stack:** 素の ES modules、`node:test`。

**Spec:** `docs/superpowers/specs/2026-12-12-command-battle-design.md` §5.1〜5.7(5.3 属性は無し)。キャラの元ネタは Vault `00_Inbox/キャラクター.md`、声は `assets/voice/<friend>/`。受け入れ基準は Vault の `03_Projects/Command-Battle.md`。

## Global Constraints
- 属性は無し(2026-12-13 ユーザー決定)。キャラデータの `element` は不要になり、ダメージに属性倍率は掛からない。ログに「効果ばつぐん」は出ない
- friend の id は声のフォルダ名と同じ: nakata ogata yamaguchi usukura kinpara naoto sugai kazuma matsumura。キャラ id は `<friend>-sr` / `<friend>-ssr`
- 回復の技: `{ kind: 'heal', target, ratio, cure? }` — 対象の最大 HP × ratio を回復(最大 HP を超えない、倒れているキャラには効かない)。`cure: true` なら毒も治す。連携倍率は掛けない
- 技の追加効果: どの技にも `also: [技…]` を付けられ、本体のあとに同じ対象指定で順に適用する(`also` の中の `also` は使わない)
- 特性を1つ足す: `regen`(ターン終了時に最大 HP の 5% 回復。数値は `BALANCE.regenRatio`)
- 友情技は友人どうし 10 組(ユーザー要望「たくさん」「相乗効果や特殊効果」)。追加効果で回復・バフ・毒などを付ける
- SR は支援寄り(spec §5.1 の提案)、SSR は強い。数値は遊んで直す前提のたたき台
- 既存セーブは消す(2026-12-13 ユーザー了承)。セーブのキーを `cb-save2` に変える(最初からやり直し、1000 石)
- 練習の相手は本物のキャラからランダムに3人(同じ友人は1人まで)。編成が無いときの自分は仮キャラ
- キャラ一覧の表(たたき台)を Vault `00_Inbox/Command-Battle キャラ一覧(たたき台).md` に書き、ユーザーが直せるようにする
- コミットメッセージは日本語、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus
1. **回復で最大 HP を超える・倒れたキャラが回復する**: しない(Task 1 にテスト)
2. **追加効果の対象**: 単体技の追加効果は同じ相手、全体技は全員。追加効果の途中で対象が倒れたら飛ばす(Task 1 にテスト)
3. **友情技の追加効果**: 友情技に差し替わったときも `also` が働く(Task 1 にテスト)
4. **データの整合**: 18体すべて検証を通り、技4つ・技1と必殺技は MP 0、友情技のペアは実在する friend(Task 2 にテスト)
5. **ガチャ・練習に仮キャラが出ない**(Task 2 にテスト)

---

### Task 1: バトル計算の追加(属性撤去・回復・追加効果・regen)

**Files:** Modify `src/battle/damage.js`・`src/battle/effects.js`・`src/battle/traits.js`・`src/battle/state.js`・`src/data/balance.js`・`src/data/validate.js`・`src/ui/log.js`・`src/ui/timeline.js`、Delete 属性の使用(`src/data/elements.js` は削除)、Test 既存テストの属性部分の書き換えと新規テスト

**Interfaces:**
- イベント `{ type: 'heal', unit, amount, hp }`、`{ type: 'cure', unit }`
- ログ: 「{名前}の HP が {n} 回復」「{名前}の毒が治った」「{名前}の特性:回復」
- 再生: heal は数字(緑)と効果音 `se-heal`、声 `heal`
- [ ] テスト → 失敗を確認 → 実装 → `npm test` 全 PASS → コミット `バトル: 属性を撤去し、回復・追加効果・特性「再生」を追加`

### Task 2: 18体と友情技、ガチャ・練習・セーブ

**Files:** Modify `src/data/characters.js`・`src/game/gacha.js`・`src/game/save.js`・`src/main.js`、Test `tests/data.test.js`・`tests/gacha.test.js`
- `export const playableIds = () => …`(hidden でないキャラ)。ガチャの抽選は playable だけ
- [ ] テスト → 失敗を確認 → 実装 → `npm test` 全 PASS → コミット `データ: 友人9人(18体)と友情技10組`

### Task 3: たたき台の表と手動確認

- [ ] Vault にキャラ一覧の表を書く
- [ ] 手動確認(Chrome): ガチャで本物のキャラが出る / 練習の相手が本物 / 回復・追加効果・友情技がログに出る / 声のファイルが読まれる(ネットワーク) / 古いセーブが残っていても新しいキーで 1000 石から
