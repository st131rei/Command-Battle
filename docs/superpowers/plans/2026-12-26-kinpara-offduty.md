# きんぱら SSR〈非番の自衛官〉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 誕生日記念の限定キャラ `kinpara-ssr-bd`(妨害役。発見・BAN・ヘッドショット・制圧射撃)を足し、全員に配る。

**Architecture:** 発見は `unit.spots = [{ turns }]`(マーキング `marks` と同じ形・同じ減らし方)。防御への効きは `damage.js` の防御の計算で `0.85 ** spots.length`。BAN は `unit.ban = { skill: <技名>, turns: 2 }` を `canUseSkill` と `turn.js` の行動直前で見る。新しい処理は `src/battle/spot.js` に集める。

**Tech Stack:** 素の ES modules、`node --test`(`npm test`)。

**Spec:** `docs/superpowers/specs/2026-12-26-kinpara-offduty-design.md`

## Global Constraints
- 値は `BALANCE.spot = { mult: 0.85, turns: 5, max: 5 }` に置く。ほかに直書きしない
- 既存キャラの数値・挙動は変えない。`tests/golden` の差分は「新キャラが出る試合」だけであること
- ゲームの文言に説明のかっこ書きを付けない(値をそのまま見せる)
- 版の印は `20261226t`(index.html・sw.js などいつもの場所すべて)

## Review Focus
- 発見5個の敵にさらに付けたとき: 数は5のまま、いちばん残りの短い1個が5ターンに戻る
- BAN した敵が同じターンに封じられた技を選んでいた(きんぱらより遅い): 不発・MP が減らない
- BAN された技しか使えない状態(MP 不足と重なる): CPU・プレイヤーの選択がほかの技(通常攻撃)に落ちて止まらない
- ヘッドショットがかばわれた: 当たったキャラの発見の数で威力を数え、当たったキャラの発見を消す
- 強化解除・治療・受取拒否・プレゼント・逆鱗の形見の処理で発見が消えない・移らない

---

### Task 1: 発見(状態・防御・減り方)と BAN の土台

**Files:**
- Create: `src/battle/spot.js`
- Modify: `src/data/balance.js`、`src/battle/damage.js`(防御)、`src/battle/effects.js`(`endOfTurn` で `spots` を `marks` と同じく減らす、`ban.turns` も減らして0で消す)、`src/battle/state.js`(`canUseSkill`: `unit.ban?.skill === skill.name` なら false)
- Test: `tests/spot.test.js`(新規)

**Interfaces:**
- Produces: `addSpots(ctx, target, n)`(上限処理込み。イベント `{ type: 'spot', unit, count }`)、`spotCount(unit) -> number`、`clearSpots(ctx, unit)`(イベント `{ type: 'spotClear', unit }`)、`banSkill(ctx, actor, target)`(封じる技の選び方は spec。イベント `{ type: 'ban', unit, skill }`)。`unit.lastSkill`(行動のたびに `turn.js` で必殺技以外の技名を記録)

- [ ] テスト: 発見1個で防御 ×0.85、3個で ×0.85³(`calcDamage` で確かめる)
- [ ] テスト: 6回付けても5個、最短の1個が5ターンに戻る
- [ ] テスト: 5回 `endOfTurn` で消える。付けた時期が違えば別々に消える
- [ ] テスト: `dispel`・治療・`stealBuffs`・`refuse` の後も `spots` が変わらない
- [ ] テスト: `banSkill` は `lastSkill` を封じ、無ければ必殺以外で MP 最大の技。`canUseSkill` が false、2回の `endOfTurn` で解ける。重ねたら上書き
- [ ] 実装 → `npm test` 全部通る → コミット

### Task 2: キャラと4つの技

**Files:**
- Modify: `src/data/characters.js`(`LIMITED` に `limited('bd', '非番の自衛官', 'disrupt', char('kinpara', 'きんぱら', 'SSR', b(460, 70, 110, 80, 100, 80), 120, 'tough', [...]))`、`voice: 'kinpara-bd'`、`spec`(発見・BAN の説明))、`src/data/validate.js`(新しい項目)、`src/battle/effects.js`、`src/battle/turn.js`
- Test: `tests/kinpara-bd.test.js`(新規)

**Interfaces:**
- Consumes: Task 1 の関数
- Produces: 技の項目 `spots: n`(当たってダメージを受けた相手に発見 n 個)、`kind: 'ban'`、`headshot: { per: 60 }`(当たる前の発見で威力加算 → 当てた後 `clearSpots`)、`perSpot: true`(威力 = power × 発見の数。先に `spots` を付けてから計算)、必殺の `combo.patch: { spots: 2 }`

- [ ] テスト: フラッシュバン(MP 15)は敵全体に威力80、当たった敵それぞれ発見+1。かばわれたら、かばったキャラに付く
- [ ] テスト: BAN(MP 20)で発見+2・技が封じられる。きんぱらより遅い敵が封じられた技を選んでいたら不発、MP そのまま、イベント `banned`
- [ ] テスト: ヘッドショット(MP 15)は発見3個の敵に威力 100+180、その後発見0。かばわれたら当たったキャラの数で計算
- [ ] テスト: 制圧射撃は発見0の敵に威力120(付けてから1個)、発見4の敵に威力600(5個)。連携なら付ける数2
- [ ] テスト: CPU(`cpuCommands`)が BAN 済みの技を選ばない。全部使えなくても通常攻撃で止まらない
- [ ] 実装 → `npm test` → コミット

### Task 3: CPU の使い方

**Files:** `src/battle/ai.js`、Test: `tests/cpu.test.js`
- [ ] ヘッドショットは発見3個以上の敵がいるとき、BAN は必殺ゲージや回復を持つ強い敵に、フラッシュバンは敵が2体以上のとき。値打ちの付け方は任せる
- [ ] テスト: 発見4個の敵がいるときヘッドショットを選ぶ → コミット

### Task 4: 画面

**Files:** `src/ui/battle-screen.js`・`css/parts.css`(札に照準の印🎯と数・いちばん長い残りターン。BAN は札に「BAN」と技名)、`src/ui/picker.js`(封じられた技は灰色・選べない)、`src/ui/log.js`・`src/ui/timeline.js`(`spot`・`spotClear`・`ban`・`banned` の1行ログ)、`src/ui/describe.js`・`src/ui/spec-lines.js`・`src/ui/rulebook.js`(発見・BAN)、`src/ui/portrait.js`
- Test: `tests/describe.test.js`・`tests/picker.test.js`、`python scripts/ui-check.py` で見る
- [ ] テスト → 実装 → 画面を見る → コミット

### Task 5: 絵・声・配る・強さ・お知らせ

**Files:**
- 絵(Codex の画像生成): `assets/chars/kinpara-ssr-bd.jpg`(いつもの絵柄。迷彩の上着・ヘッドセット・コントローラーと銃。実在の部隊章や既存作品はまねない)、`assets/ui/awaken/kinpara-ssr-bd.png`(`scripts/stone-from-art.ps1`)
- 声(Claude が ElevenLabs で): `assets/voice/kinpara-bd/` に attack1・attack2・damage1・damage2・faint・heal・select・special・victory の mp3
- `src/data/gifts.js`(`bd-kinpara-2026`、start `jst(2026, 12, 26)`、なおとと同じ形)、`src/data/banners.js`(`bd-kinpara`「きんぱら誕生日ガチャ」、`jst(2026, 12, 26)`〜`jst(2026, 12, 29)`)、`src/data/power.js`(`node scripts/power-calibrate.mjs`)、`src/game/news.js`(プレゼント・ガチャの2本)、`precache.json`、版の印、`tests/golden`(`node scripts/golden-update.mjs`)
- [ ] `node scripts/balance-sim.mjs` で他の限定 SSR と勝率を比べ、外れていれば威力・MP・ステータスを調整
- [ ] `npm test` 全部通る → コミット → dev に push
