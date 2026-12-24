# まつむら SSR〈ドッグトレーナー〉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 限定キャラ `matsumura-ssr-dog` を、相棒アレン(まつむらの札の中の HP)・マーキングの追撃・逆鱗モードつきで足し、ピックアップガチャで出す。

**Architecture:** アレンは独立したユニットではなく、まつむらのユニットの `dog` 項目に持つ。敵がアレンを狙うときの対象は文字列 `'<持ち主の id>:dog'`(例 `'B1:dog'`)。マーキングは受けた側のユニットの `marks` に `{ owner, turns, keep }` で持つ。逆鱗は持ち主の `rage`。技の入れ替えは `skillsOf(unit)` が `rage` のとき `rageSkills` を返すことで、画面・CPU・コマンドすべてに効かせる。新しい項目は、このキャラがいるときだけ作る(ほかのゴールデンを変えない)。

**Tech Stack:** 素の ES モジュール、`node --test`(`npm test`)。

**Spec:** `docs/superpowers/specs/2026-12-24-matsumura-dog-design.md`

## Global Constraints
- id `matsumura-ssr-dog`、二つ名「ドッグトレーナー」、role `attack`、`voice: 'matsumura-dog'`。base: `b(540, 60, 120, 95, 95, 60)`、gaugeMax 120、trait `loyalDog`、trait2 はアンカー(`limited()` が付ける)
- 犬の名前は「アレン」。画面・ログの文言は「アレン」と書く(「犬」と書かない)
- 数字は `BALANCE.dog` にまとめる: `{ hpRatio: 0.4, chasePower: 100, stayMult: 1.2, stayMax: 3, rageAtk: 1.5, keepsakeMult: 1.2, rageCost: 0.2, markTurns: 2 }`
- 技(ふだん): マーキング 100(MP 0、マーキング 2ターン)/ まて MP 15 / 遠吠え MP 15(敵全体 MP −7 必ず、攻撃 ×0.85 2ターン 確率 0.7)/ ゴールデンタイム 60 × 3回 敵全体、会心でマーキング 2ターン、連携で 3ターン
- 技(逆鱗): 怒りの掌底 130 / 仇討ち MP 15 威力 150 × 1.2^形見 / 咆哮 MP 15 敵全体 攻撃・防御 ×0.85 2ターン(確率 0.7)/ 逆鱗 400 単体、撃ったあと最大 HP の 20% を失う(倒れることもある)
- 画面の文言に説明のかっこ書きを付けない(「仕様」タブだけは例外)
- お知らせ(`src/game/news.js`)を同じ push に入れる。版の印(`index.html` などの `20261224x`)を上げる
- 既存の golden(`tests/golden`)は、このキャラを足したことによる追加以外で変わってはいけない

## Review Focus
1. 両チームにドッグトレーナー(オンライン・CPU 戦のミラー)→ マーキングは付けた人の犬にしか反応せず、互いのアレンを狙える(Task 2・4 のテスト)
2. 敵がアレンを選んだが、動く前にアレンが倒れていた → 同じ側の生きているユニットからランダムに選び直す(Task 4)
3. 追撃の途中で相手が倒れる/追撃で倒した → 残りの追撃は出さず、まつむらに撃破のゲージ(Task 2)
4. ターンの途中で逆鱗になった → そのターンのまだ動いていないまつむらの行動は、同じ番号の逆鱗の技で動く。MP が足りなければ技1(Task 3)
5. ゲストが不正な対象(`'B9:dog'`、アレンのいないユニットの `':dog'`、時間指定便でアレン)を送る → ランダムなユニットに直し、両端末で同じ結果(Task 4)

---

### Task 1: アレン(HP・受けるダメージ・回復・後を追う・忠犬)

**Files:**
- Modify: `src/data/balance.js`(`BALANCE.dog`)
- Modify: `src/data/characters.js`(`matsumura-ssr-dog` を `LIMITED` に。`dog: { name: 'アレン' }`、`skills`、`rageSkills`、`spec`)
- Modify: `src/data/validate.js`(新しい種類 `stay`・`mpDrain`、特性 `loyalDog`、技の新しい項目 `mark`・`hits`・`markOnCrit`・`needsDog`・`keepsake`・`selfCost`。`rageSkills` も4つ)
- Modify: `src/battle/state.js`(`makeUnit`: キャラに `dog` があれば `dog: { hp, max, alive: true }`・`stay: 0`・`rage: false`。`skillsOf` が `rage` なら `rageSkills`)
- Create: `src/battle/dog.js`(アレンまわりの関数をここに集める)
- Modify: `src/battle/effects.js`・`src/battle/traits.js`
- Test: `tests/dog.test.js`(新規)

**Interfaces:**
- Produces(`src/battle/dog.js`):
  - `dogId(owner) -> string`(`${owner.id}:dog`)、`dogOwner(state, id) -> unit | null`(id が `':dog'` で終わり、持ち主に `dog` があるとき)、`dogAlive(unit) -> boolean`(`unit.alive && unit.dog?.alive && !unit.rage`)
  - `hitDog(ctx, actor, owner, power, opts) -> void`: `calcDamage(actor, owner, power, rng, { ...opts, mult })` で計算(防御はまつむら。`mult` はサドンデス × `opts.mult`)、`{ type: 'dogDamage', actor, owner, amount, crit, hp }`。0 になったら `dogFaint(ctx, owner, false)` と、actor に撃破のゲージ。被弾ゲージは誰にも足さない
  - `dogFaint(ctx, owner, follow) -> void`: `dog.alive = false`、`{ type: 'dogFaint', owner, follow }`。`follow` が false で持ち主が生きていれば逆鱗(Task 3 の `enterRage`)
  - `healDog(ctx, owner, ratio) -> void`: 最大の `ratio` 倍を回復。`{ type: 'dogHeal', owner, amount, hp }`
- 呼び出す場所:
  - `applySkill`: 敵全体の攻撃(`attack`、または威力のある `poison`)の本体を、opts.isExtra でないとき、相手側の `dogAlive` の持ち主ごとに1回 `hitDog`(全体の対象を回ったあと。`hits` があれば1回ごと)
  - `EFFECTS.heal`: 対象が `allyAll` の技で、t に生きているアレンがいれば `healDog(ctx, t, skill.ratio)`(t の回復無効は関係なし)
  - `applyHpLoss`: 倒れたとき、`dog?.alive` なら `dogFaint(ctx, unit, true)`(後を追う)
  - `tryRevive`: `trait === 'loyalDog'` は `dog?.alive && !traitUsed` のときだけ起きる(HP 30%、`announce(... 'loyalDog')`)

- [ ] **Step 1: 失敗するテストを書く** — `tests/dog.test.js`
  - `'アレンの HP はまつむらの最大 HP の 40%(切り上げ)'`: `createBattle` で `units[0].dog` が `{ hp: 216, max: 216, alive: true }`(HP 540 のとき)
  - `'ほかのキャラには dog・stay・rage・marks が付かない'`
  - `'敵の全体攻撃の本体はアレンにも当たる。追加効果は当たらない'`: 全体攻撃 + `also` の全体の毒 → `dogDamage` が1件、アレンに dots なし
  - `'アレンが受けても誰の被弾ゲージも増えない。倒した側に撃破のゲージ +15'`
  - `'味方全体の回復はアレンにも効く。単体の回復は効かない'`
  - `'まつむらが倒れるとアレンも倒れる(follow: true)。逆鱗にならない'`
  - `'忠犬: アレンが生きていれば1回だけ HP 30% で起きる。2回目は起きず、アレンも後を追う'`
  - `'忠犬: アレンが倒れていれば起きない'`
- [ ] **Step 2: `npm test` で新しいテストが落ちることを確かめる**
- [ ] **Step 3: 上の Interfaces どおりに作る**(キャラのデータは全部入れておく。種類 `stay`・`mpDrain` や `mark` などの中身は Task 2・3 で作るので、この時点では EFFECTS に無くてよい。validate は通す)
- [ ] **Step 4: `npm test` が全部通る。`tests/golden` が変わっていない(`git diff --stat tests/golden` が、このキャラの追加ぶんだけ)**
- [ ] **Step 5: コミット**

### Task 2: マーキング・追撃・まて・遠吠え・ゴールデンタイム

**Files:**
- Modify: `src/battle/dog.js`・`src/battle/effects.js`・`src/battle/turn.js`(`act` の聖なる光の2回目に `isRepeat: true`、`fireSpecial` で `combo.patch` を混ぜる)・`src/battle/state.js`(`canUseSkill`: `needsDog` は `dogAlive` のときだけ、`stay` は `stay < stayMax` のときだけ)
- Test: `tests/dog.test.js`

**Interfaces:**
- Produces(`dog.js`):
  - `addMark(ctx, owner, t, turns) -> void`: `t.marks ??= []` に `{ owner: owner.id, turns }` を1つ足す。`{ type: 'mark', unit, owner, count, turns }`(count は owner の分の数)
  - `chase(ctx, actor, t) -> void`: t の marks のうち、owner が actor と同じ側で `dogAlive` のものを持ち主ごとに数え、その数だけ `{ type: 'chase', owner, target }` → `calcDamage(owner, t, BALANCE.dog.chasePower, rng, { mult: stayMult^owner.stay × サドンデス })` → `applyDamage(ctx, owner, t, amount, crit)`。t が倒れたら止める。アンカー・かばう倍率は乗せない。反撃は起こさない
- 技のデータの項目: `mark: true`(本体が当たった相手に、持ち主の `dogAlive` のときマーキング `markTurns`)、`hits: 3`(本体を3回)、`markOnCrit: 2`(会心が出た相手にマーキング)、`needsDog: true`、`combo: { text, also: [], patch: { markOnCrit: 3 } }`
- `EFFECTS.stay`: `actor.stay += 1`、`{ type: 'stay', unit, count }`。`EFFECTS.mpDrain`: `t.mp = max(0, t.mp - skill.amount)`、`{ type: 'mp', unit, mp, drain: amount }`
- 追撃を出す場所: `EFFECTS.attack` と威力のある `EFFECTS.poison` で、ダメージのあと t が生きていて、opts に `isExtra`・`isCounter`・`isRepeat`・`isChase` がないとき `chase(ctx, actor, t)`。判定は実際に受けたキャラ(かばったキャラが受けたら、そのキャラのマーキング)
- `dealDamage` は `{ killed, crit }` が分かるように、`calcDamage` の `crit` を呼び出し元へ返す(`markOnCrit` 用)。今の戻り値(倒したか)を使っている所は直す
- マーキングの残り: `endOfTurn` の mods を減らす所で `marks` も −1、`keep` のものは減らさない。0 で消す

- [ ] **Step 1: 失敗するテストを書く**
  - `'マーキング: 当てた相手にマーキングが1つ(2ターン)。重ねると2つ'`
  - `'マーキング: 2ターン目の終わりに消える。1つずつ別に消える'`
  - `'追撃: 味方がマーキング2つの敵を攻撃すると、アレンが2回追撃(威力 100、まつむらの攻撃で計算)'`
  - `'追撃: 全体攻撃はマーキングの敵それぞれに出る'`
  - `'追撃: 追加効果・反撃・聖なる光の2回目・荷物・継続ダメージ・追撃では出ない'`
  - `'追撃: 攻撃で倒れた敵には出ない。追撃の途中で倒れたら残りは出ない。倒したらまつむらに撃破のゲージ'`
  - `'追撃: アンカーの 1.5 倍は乗らない。まて2回で 1.44 倍'`
  - `'追撃: 相手のドッグトレーナーのマーキングには反応しない'`
  - `'まて: 3回で選べなくなる。アレンが倒れたら選べない'`
  - `'遠吠え: 敵全体の MP −7(0 で止まる)、攻撃 ×0.85 は確率'`
  - `'ゴールデンタイム: 敵全体に3回。会心の相手にだけマーキング。途中で付いたマーキングに、そのあとの回で追撃が出る'`
  - `'ゴールデンタイム: 連携するとマーキングが3ターン'`
- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 作る**
- [ ] **Step 4: `npm test` が全部通る。golden はこのキャラの追加ぶんだけ**
- [ ] **Step 5: コミット**

### Task 3: 逆鱗モード・形見・逆鱗の技

**Files:**
- Modify: `src/battle/dog.js`・`src/battle/effects.js`・`src/battle/damage.js`(`effectiveStat` の atk に `rage` のとき ×`rageAtk`)・`src/battle/turn.js`
- Test: `tests/dog.test.js`

**Interfaces:**
- Produces: `enterRage(ctx, owner) -> void`: `owner.rage = true`、場の全ユニットの marks のうち owner のものを `keep: true` に。`{ type: 'rage', unit }` と、形見があれば `{ type: 'keepsake', owner, count }`
- 技のデータ: 仇討ちに `keepsake: true`(t の `keep` で owner が actor の marks の数 n、`hit.mult × keepsakeMult^n`)、逆鱗に `selfCost: 0.2`(本体のあと、生きていれば `ceil(最大 HP × 0.2)` を `applyHpLoss` で失う。`{ type: 'selfDamage', unit, amount, hp }`。倒れたら普通の撃破と同じく `faint`)
- 逆鱗のあいだは `mark`・`markOnCrit` を付けない(`dogAlive` が false なので自然にそうなる)
- そのターンの途中で逆鱗になったとき: まだ動いていない行動は同じ番号の `rageSkills`。`act` で MP が足りなければ技1に落とす(`canUseSkill` を `act` の始めで見直す)

- [ ] **Step 1: 失敗するテストを書く**
  - `'アレンが倒れると逆鱗: 攻撃 ×1.5(解除・奪うで消えない)、技が逆鱗の4つになる'`
  - `'形見: アレンが倒れた時点のマーキングが残り続け、新しくは付かない'`
  - `'仇討ち: 形見2つの敵に 1.44 倍。ほかの技には形見の倍率が乗らない'`
  - `'逆鱗(必殺): 撃ったあと最大 HP の 20% を失い、それで倒れることもある。忠犬は起きない'`
  - `'ターンの途中で逆鱗: まだ動いていないまつむらは同じ番号の逆鱗の技で動く'`
- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 作る**
- [ ] **Step 4: `npm test` が通る**
- [ ] **Step 5: コミット**

### Task 4: アレンを狙う(コマンド・CPU)

**Files:**
- Modify: `src/battle/commands.js`(`resolveTarget`: 技が敵単体で、`attack` か威力のある `poison` なら、敵側の `dogAlive` の持ち主の `dogId` を受け付ける。それ以外の技でアレンを指したら今までどおりランダム)
- Modify: `src/battle/turn.js`(`act`: 対象がアレンで、もう倒れていたら敵側の生きているユニットからランダム。`retarget` イベント)
- Modify: `src/battle/effects.js`(`targetsOf` の既定: アレンの id なら、持ち主に `hitDog` するだけ。かばう・反撃・追加効果の単体の状態異常は無し。追加効果の自分・味方向けは今までどおり)
- Modify: `src/battle/ai.js`(考えて選ぶとき、アレンも単体攻撃の候補にする。まては `stay < 3` で序盤に、遠吠えは敵の MP が多いとき。値打ちの付け方は任せる)
- Test: `tests/dog.test.js`、`tests/cpu.test.js`

- [ ] **Step 1: 失敗するテストを書く**
  - `'単体攻撃でアレンを狙える。かばうに吸われない。反撃は起きない。毒は付かない'`
  - `'時間指定便・受取拒否・弱体の技でアレンを指すと、ランダムなユニットになる'`
  - `'アレンを指したが動く前に倒れていた → 生きているユニットに選び直す'`
  - `'不正な対象 B9:dog・アレンのいないユニットの :dog は、ランダムなユニットになる'`
  - `'ミラー: 両チームのまつむらが互いのアレンを狙える'`
  - `cpu.test.js`: `'CPU がアレンを狙うことがある。まてを4回は選ばない'`
- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 作る**
- [ ] **Step 4: `npm test` が通る**
- [ ] **Step 5: コミット**

### Task 5: 画面(アレンの札・HP バー・マーキング・逆鱗の絵・ログ・説明)

**Files:**
- Modify: `src/ui/battle-screen.js`・`css/parts.css`(まつむらの札に、アレンの HP バーと、敵が対象を選ぶときに押せる小さな「アレン」の札。倒れたら灰色。マーキングの敵に🐾と数・いちばん長い残りターン。形見は残りターンの代わりに形見とわかる印。逆鱗で札の絵を `assets/chars/matsumura-ssr-dog-rage.jpg` に)
- Modify: `src/ui/picker.js`(敵単体の攻撃の技を選んだとき、アレンも選べる)
- Modify: `src/ui/log.js`・`src/ui/timeline.js`(新しいイベントの1行ログ: 追撃「アレンの追撃!」、マーキング、まて、遠吠え、アレンが倒れた・後を追った、逆鱗、形見、自分のダメージ、忠犬)
- Modify: `src/ui/describe.js`・`src/ui/spec-lines.js`(技の説明。逆鱗の技も「仕様」タブで見られる)
- Modify: `src/ui/rulebook.js`(アレン・マーキング・遠吠え・逆鱗モード・形見・忠犬)
- Modify: `src/ui/portrait.js`(顔の位置。既定と同じ値は入れない)
- Test: `tests/describe.test.js`・`tests/spec-lines.test.js`・`tests/picker.test.js`、`python scripts/ui-check.py` で画面を見る

- [ ] **Step 1: 失敗するテストを書く**(説明の文言・アレンを選べるピッカー・逆鱗の技が仕様に出る)
- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 作る**
- [ ] **Step 4: `npm test` が通る。ui-check でバトル画面(アレンの札・バー・🐾・逆鱗の絵)を目で確かめる**
- [ ] **Step 5: コミット**

### Task 6: 絵と声

**Files:**
- Create: `assets/chars/matsumura-ssr-dog.jpg`(まつむらとゴールデンレトリバーのアレン。いつもの絵柄)、`assets/chars/matsumura-ssr-dog-rage.jpg`(怒ったまつむら)、`assets/ui/awaken/matsumura-ssr-dog.png`(`scripts/stone-from-art.ps1`)
- Create: `assets/voice/matsumura-dog/*.mp3`(今の `assets/voice/matsumura/` と同じ名前のファイル + 逆鱗用 `rage.mp3`・`rage-attack.mp3`)、アレンの吠え声 `assets/voice/matsumura-dog/allen-chase.mp3`・`allen-faint.mp3`・`allen-howl.mp3`
- Modify: `src/ui/audio.js`(追撃・アレンが倒れる・遠吠え・逆鱗で鳴らす)、`precache.json`
- 絵は Codex の画像生成、声は Claude が ElevenLabs(声を設計して保存 → 台詞を作る。まつむらは今の声に近い男性の声)。どちらも Claude が見て・聞いてから入れ、`00_Inbox/★ 必要な素材.md` に記録する

- [ ] **Step 1: 絵を作らせて確かめる**
- [ ] **Step 2: 声を作って確かめる**
- [ ] **Step 3: 入れて `npm test`(audio・precache のテスト)が通る**
- [ ] **Step 4: コミット**

### Task 7: ピックアップガチャ・強さ・お知らせ

**Files:**
- Modify: `src/data/banners.js`(`pu-matsumura`、「まつむらピックアップガチャ」。期間はユーザーに聞く。決まるまでは `start: null` で出さない、または仮の期間をユーザーに見せる)
- Modify: `src/data/power.js`(`node scripts/power-calibrate.mjs` で測る。ほかの限定と同じ条件)
- Modify: `src/game/news.js`、版の印、`tests/golden`(`node scripts/golden-update.mjs`。追加ぶんだけか確かめる)
- 強さは、おがた〈郵便屋さん〉(252)とすがい〈冬の選手権〉(177)のあいだに入るよう、`BALANCE.dog.chasePower` などで合わせる。ふだんと逆鱗(アレンを最初に倒した場合)も別に測り、逆鱗のほうが強くならないようにする

- [ ] **Step 1: 測る。数字を合わせて測り直す**
- [ ] **Step 2: ガチャ・お知らせ・版の印**
- [ ] **Step 3: `npm test` が通る**
- [ ] **Step 4: コミット(dev に push はユーザーに結果を見せてから)**
