# ログインボーナス 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 7日ひと回りのログインボーナスを、その日最初にホームを開いたときの小窓で受け取れるようにする。聖晶に通貨の絵を付ける。

**Architecture:** 報酬の表(data)と、日付の判定・受け取り(game、DOM なし)を分けてテストする。小窓は main.js の `checkHome()`(お祝い演出の後)から開く。

**Tech Stack:** 素の ES modules、`node --test`。

**Spec:** `docs/superpowers/specs/2026-12-21-login-bonus-design.md`

## Global Constraints
- 日付の区切りは日本時間 0:00。日付キーは 'YYYY-MM-DD'(JST)
- 報酬: 1 星片100 / 2 飴10 / 3 星片150 / 4 聖晶10 / 5 星片200 / 6 飴20 / 7 星片500+聖晶20。セーブのキーは stones(星片)・candy(飴)・shards(聖晶)
- セーブ項目 `loginBonus: { count, last }`。項目が無い古いセーブには normalize で作らない(events と同じ書き方)
- 画面の文に説明のかっこ書きを入れない。値はそのまま見せる
- お知らせ(src/game/news.js の先頭)に1件、版の印(index.html の main.js?v= と sw.js)を上げて `python scripts/make-importmap.py`

## Review Focus
- 日本時間 23:59 と 0:00 をまたぐ: 23:59 に受け取ったら、0:00 過ぎにまた受け取れる(UTC の日付で判定していない)
- 同じ日に2回: 受け取った後に開き直しても小窓が出ず、claim しても何も増えない
- 7日目の次: count=7 のとき次は1日目(day=1)
- 時計が戻った(last が今日より未来): 受け取れない扱いにする(二重取り防止)
- 閲覧専用・新しい版のセーブ(`canEdit()` が false / `save.v > SAVE_VERSION`)では小窓を出さない

---

### Task 1: 報酬の表と、判定・受け取り

**Files:**
- Create: `src/data/login-bonus.js`, `src/game/login-bonus.js`, `tests/login-bonus.test.js`
- Modify: `src/game/save.js`(normalize に `loginBonus`)

**Interfaces:**
- Produces:
  - `LOGIN_BONUS: Array<{ stones?: number, candy?: number, shards?: number }>`(長さ7)
  - `dayKey(now: number): string` — JST の 'YYYY-MM-DD'
  - `loginBonusToday(save, now): { day: 1..7, reward } | null` — 今日まだ受け取っていなければ次のマス、受け取り済み・last が未来なら null
  - `claimLoginBonus(save, now): { save, day, reward } | null` — 受け取れなければ null。報酬を足し `loginBonus: { count: count+1, last: dayKey(now) }`
  - `normalizeLoginBonus(raw): { count: int>=0, last: string|'' }`

- [ ] **Step 1: テストを書く**(`tests/login-bonus.test.js`)
  - `dayKey(Date.parse('2026-12-21T14:59:00Z')) === '2026-12-21'`、`dayKey(Date.parse('2026-12-21T15:00:00Z')) === '2026-12-22'`
  - 項目なしのセーブ → `loginBonusToday` は `{ day: 1, reward: { stones: 100 } }`
  - claim 1回 → stones +100、`loginBonus` が `{ count: 1, last: '2026-12-21' }`。同じ日にもう一度 → `loginBonusToday` も `claimLoginBonus` も null
  - JST 23:59 に claim → JST 0:00 過ぎに `day: 2, reward: { candy: 10 }`
  - count=6 → `day: 7`、claim で stones +500・shards +20。count=7 → `day: 1`
  - 3日休んでも count=2 の次は day 3
  - last が今日より後 → null
  - `normalize({ ...有効なセーブ })` に loginBonus が無ければ結果にも無い。`normalizeLoginBonus({ count: -1, last: 5 })` → `{ count: 0, last: '' }`
- [ ] **Step 2: `npm test` で失敗を確かめる**
- [ ] **Step 3: 実装する**。day = `count % 7 + 1`。判定は文字列の比較(`last >= today` なら null)
- [ ] **Step 4: `npm test` がすべて通る**
- [ ] **Step 5: コミット**

### Task 2: 聖晶の通貨の絵

**Files:**
- Modify: `src/ui/dom.js`(`currency` に `'聖晶': 'shard'`、`amounts` の正規表現に `聖晶`)
- 前提: `assets/ui/shard-64.png` / `shard-128.png`(Claude が確認済みのもの)

- [ ] **Step 1: 変更して、`amounts('聖晶 10')` が img(src 'assets/ui/shard-64.png')を含むことを、既存の dom のテストがあればそこに足す(無ければ画面で確認)**
- [ ] **Step 2: コミット**

### Task 3: ホームの小窓・お知らせ・版の印

**Files:**
- Modify: `src/main.js`(`checkHome()`)、`css/parts.css`、`src/game/news.js`、`index.html`、`sw.js`、importmap

- [ ] **Step 1: `checkHome()` のお祝い演出の分岐の後(invitePending より前)に**: `loginBonusToday(save, Date.now())` があり、ホームが見えていて `canEdit()` かつ `save.v <= SAVE_VERSION` なら、`openModal({ title: 'ログインボーナス', body, actions: [{ label: '受け取る', primary: true, onClick }] })` を開いて return
  - body: 7マスの横並び(`.lb-days`、各マス `.lb-day` に「N日目」と `amounts` で報酬の絵と数。受け取り済みのマスは `.done`、今日は `.today` で光らせる)。ひと回り目の受け取り済み = `count % 7` 個
  - 受け取る: `claimLoginBonus` → `setSave(result.save, true)`、toast に `amounts` 用の文(例 `星片 100 を受け取りました`)。上の数字(topbar)を更新する既存の処理を通す
  - 閉じる(✕)で受け取らずに閉じた場合は、その日はもう出さない(端末の sessionStorage ではなく、メモリ上の変数で同じ起動中は再表示しない。次に開いたときはまた出る)
- [ ] **Step 2: CSS**: 縦 375px の横画面で7マスが1行に収まる。今日のマスは金色の枠と弱い光
- [ ] **Step 3: お知らせ** `{ id: '2026-12-21-login-bonus', date: '2026-12-21', cat: 'feature', title: 'ログインボーナスを始めました', body: ['毎日はじめてホームを開くと、ログインボーナスを受け取れます。', '7日目は星片500と聖晶20です。休んでも続きから進みます。'] }`
- [ ] **Step 4: 版の印を上げ、`python scripts/make-importmap.py`、`npm test`**
- [ ] **Step 5: ui-check でホーム(小窓あり)とお知らせを 3 サイズで確認。ほかの経路が変わっていないこと**
- [ ] **Step 6: コミットして dev に push**
