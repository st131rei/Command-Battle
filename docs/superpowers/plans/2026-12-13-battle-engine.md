# バトルエンジン(WBS 工程2〜4)Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 画面・通信から切り離した 3対3 バトル計算(キャラデータ形式・ターン処理・ダメージ・属性・バフ/デバフ・状態異常・必殺技・連携・友情技・特性)を、自動テスト付きの純粋な JS モジュールとして作る。

**Architecture:** `src/data/` にコードと分けたデータ(属性表・調整用数値・仮キャラ)、`src/battle/` に計算。中心は `resolveTurn(state, commands, rng)` で、受け取った状態を書き換えずに新しい状態と構造化イベント列(ログ)を返す。乱数は引数で注入し、テストでは固定シードで再現する。状態は JSON でそのまま送れる形(工程6でホストからゲストへ送る)。

**Tech Stack:** 素の ES Modules(ビルドなし)/ Node 24 の `node:test` + `node:assert/strict` / 依存パッケージなし

**Spec:** `docs/superpowers/specs/2026-12-12-command-battle-design.md`(5.1〜5.7 と 7 が対象)。受け入れ基準は Vault の案件ノート `03_Projects/Command-Battle.md` の「受け入れ基準 (oracle)」節(バトル・必殺技節を下に写す)

## Global Constraints

- 3対3。相手を全員倒したら勝ち。控え・交代なし
- 各キャラ: 属性(4種のどれか)/ ステータス HP・MP・攻撃力・防御力・素早さ・集中力 / 必殺ゲージ必要量(キャラ固定)/ 特性1つ / 技4つ(技1〜3 + 必殺技)
- 技1 は MP 消費なし。技2・技3 は MP を消費する
- そのターンに選ばれた必殺技を、両陣営まとめて素早さ順に先に処理し、その後に通常の技を素早さ順に処理する
- 時間切れ(コマンド未指定)のキャラは技1を自動で選び、対象はランダム
- 行動時点で対象が倒れていたら、生きている別の対象に移す
- 4属性の4すくみ(A→B→C→D→A)。有利なら与ダメージ増、不利なら減
- 必殺ゲージは攻撃したとき・受けたときに溜まり、とどめを刺すと大きく溜まる。必要量に達するまで必殺技は使えない
- 連携: 同じターンに同じ側の2人以上が必殺技を撃つと、後から撃つ必殺技ほど強い(2人目 1.2倍、3人目 1.5倍)。「連携」イベントを出す
- 友情技: 特定の2人が同じターンに必殺技を撃つと、2発目が専用の友情技に変わる
- 特性の例: 1度だけ復活 / 毒にならない / 20%でカウンター / 先制
- 数値はすべて `src/data/balance.js` とキャラデータに集め、コードに直書きしない
- バトル計算は DOM・PeerJS・localStorage に触れない(Node でテストできること)
- `resolveTurn` が返す状態は `JSON.parse(JSON.stringify(state))` で同じものに戻ること
- 対象外(この計画では作らない): 1ターン複数回行動(設計 5.4「あってもよい」)、画面、通信、ガチャ、育成、愛情度補正(工程8で補正後のステータスを `createBattle` に渡す)

受け入れ基準(oracle)のうち、この計画が自動テストで裏付けるもの:
- 通常の技は素早さの高い順に行動する
- そのターンに選ばれた必殺技は、通常の技より先に、素早さ順で処理される
- 有利属性への攻撃は相性なしより大きく、不利属性では小さい
- 片方が選ばないまま時間切れ → 未選択のキャラは技1で自動行動する(タイマー自体は工程5)
- 一方の3人が全員 HP 0 で勝敗が決まる
- 必殺ゲージは攻撃・被弾で増え、とどめで大きく増える。必要量まで必殺技は使えない
- 同じ側の2人が同じターンに必殺技 → 連携、2発目のダメージが単独より大きい
- 友情技ペアの2人が同じターンに必殺技 → 2発目が友情技に変わる
- 特性(1度だけ復活 / 毒無効 / 確率カウンター)が、発動をイベントに残す形で働く

## Review Focus

1. **行動前に対象が倒れている**: 対象を生きている別の敵に移す。敵が全滅していれば、残りの行動は捨ててターンを終える(倒れたキャラは行動しない・攻撃されない)→ Task 4 のテスト
2. **同じターンに両陣営が全滅する**(毒の継続ダメージ・カウンターの相打ち): 例外を出さず `winner: 'draw'` になる → Task 5 のテスト
3. **不正なコマンド**(存在しない・倒れたユニット ID、範囲外の技番号、MP 不足、ゲージ不足の必殺技、相手側ユニットへのコマンド): 例外を出さず技1・ランダム対象に置き換える(ゲストが古い画面や改造データで送っても止まらない)→ Task 3 のテスト
4. **カウンターがカウンターを呼ぶ無限連鎖**: カウンターによる攻撃はカウンターを発動させない → Task 7 のテスト
5. **状態が JSON 往復で壊れる / 入力の状態を書き換える**: 往復後も同じ結果、入力状態は不変 → Task 8 のテスト

---

## ファイル構成

| ファイル | 責務 |
|---|---|
| `package.json` | `"type": "module"`、`"test": "node --test tests/*.test.js"` |
| `.devflow-verify.json` | `{"command": "npm test", "timeout": 120}`(終了前検証フック用) |
| `src/battle/rng.js` | シード付き乱数 |
| `src/data/elements.js` | 属性 ID・表示名・相性表 |
| `src/data/balance.js` | 調整用の数値(ダメージ・ゲージ・連携倍率・会心・状態異常) |
| `src/data/characters.js` | 仮キャラ(テンプレート)と友情技 |
| `src/data/validate.js` | キャラデータの整合チェック |
| `src/battle/damage.js` | 属性倍率・実効ステータス・ダメージ計算 |
| `src/battle/state.js` | バトル開始状態の生成・ユニット参照の小道具 |
| `src/battle/commands.js` | コマンドの正規化(不正・未指定→技1)と行動順 |
| `src/battle/effects.js` | 技の効果の適用(攻撃・バフ・デバフ・毒・身代わり・カウンター構え) |
| `src/battle/traits.js` | 特性フック |
| `src/battle/turn.js` | `resolveTurn`(必殺フェーズ→通常フェーズ→ターン終了処理→勝敗) |
| `tests/*.test.js` | 各モジュールのテスト |

---

### Task 1: 土台・乱数・属性・ダメージ計算

**Files:**
- Create: `package.json`, `.devflow-verify.json`, `src/battle/rng.js`, `src/data/elements.js`, `src/data/balance.js`, `src/battle/damage.js`
- Test: `tests/rng.test.js`, `tests/damage.test.js`

**Interfaces:**
- Produces:
  - `makeRng(seed: number) => () => number`(0 以上 1 未満。mulberry32)
  - `pick(rng, arr) => element`(`arr[Math.floor(rng() * arr.length)]`)
  - `ELEMENTS: string[] = ['fire','wind','earth','water']`、`ELEMENT_NAMES = { fire:'火', wind:'風', earth:'土', water:'水' }`
  - `BEATS = { fire:'wind', wind:'earth', earth:'water', water:'fire' }`(左が右に有利)
  - `BALANCE`(`src/data/balance.js` の名前付きエクスポート。値は下記)
  - `elementMultiplier(atkEl: string, defEl: string) => number`
  - `effectiveStat(unit, stat: string) => number`(`unit.stats[stat]` × `unit.mods` のうち同じ stat の `mult` の積。`stat` は `'atk'|'def'|'spd'|'foc'`)
  - `calcDamage(attacker, defender, power: number, rng, opts?: { mult?: number }) => { amount: number, crit: boolean, elem: number }`

`BALANCE` の値:
```js
export const BALANCE = {
  elementAdvantage: 1.3, elementDisadvantage: 0.75,
  damageScale: 0.5,          // 生ダメージ = power/100 × atk × 100/(100+def) × damageScale
  varianceMin: 0.9,          // 乱数幅 0.9〜1.0
  critMultiplier: 1.5,
  critPerFocus: 1 / 400, critMax: 0.5,   // 会心率 = min(critMax, foc × critPerFocus)
  gauge: { attack: 20, hit: 15, kill: 40 },   // とどめは attack の代わりに kill
  combo: [1, 1.2, 1.5],       // その側で n 発目の必殺技の倍率
  poisonRatio: 0.1,           // 毒: 毎ターン終了時に最大HP の 10%
  statusChanceFocus: 1 / 200, statusChanceMin: 0.1, statusChanceMax: 0.95,
  reviveRatio: 0.3,
  counterPower: 60,
};
```

ユニット(実行時)の形(Task 3 で生成。ここではテスト用に手で作る):
```js
{ id: 'A0', side: 'A', charId: 'p1-sr', element: 'fire',
  stats: { hp, mp, atk, def, spd, foc }, hp, mp, gauge: 0, gaugeMax,
  mods: [ { stat: 'atk', mult: 1.3, turns: 2 } ], status: { poison: 0 },
  guarding: false, countering: false, traitUsed: false, alive: true }
```

- [ ] **Step 1: 土台を作る** — `package.json`(`name: "command-battle"`, `private: true`, `type: "module"`, `scripts.test`)と `.devflow-verify.json` を作る。`npm test` が「テストなし」で終わることを確認
- [ ] **Step 2: 失敗するテストを書く**

```js
// tests/rng.test.js
test('同じシードなら同じ列', () => { const a = makeRng(42), b = makeRng(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b()); });
test('0以上1未満', () => { const r = makeRng(1);
  for (let i = 0; i < 1000; i++) { const x = r(); assert.ok(x >= 0 && x < 1); } });

// tests/damage.test.js  (rng は () => 0.99 固定: 乱数幅の上限付近・会心なし)
test('相性表は4すくみ', () => {
  assert.equal(elementMultiplier('fire', 'wind'), 1.3);
  assert.equal(elementMultiplier('wind', 'fire'), 0.75);
  assert.equal(elementMultiplier('fire', 'earth'), 1);
  assert.equal(elementMultiplier('water', 'fire'), 1.3); });
test('有利 > 相性なし > 不利(同じ攻撃者・同じステータス)', ...)
  // 防御側だけ element を wind / earth / water に変えて calcDamage の amount を比較
test('乱数幅の下限でも有利は相性なしの上限より大きい', ...)
  // 有利を rng=()=>0 で、相性なしを rng=()=>0.99 で計算し 有利 > 相性なし
test('ダメージは最低1', ...)   // atk 1, def 9999
test('会心は集中力で起き、1.5倍', ...)
  // foc 400 → 会心率 0.5。rng 列 [0.1(会心判定), 0.99(乱数幅)] で crit: true、foc 0 では crit: false。amount 比 ≒ 1.5
test('effectiveStat は mods の積を掛ける', ...)
  // atk 100, mods [{atk,1.3},{atk,0.5},{def,2}] → 65
test('opts.mult がダメージに掛かる', ...)   // mult 1.2 で約 1.2 倍
```
- [ ] **Step 3: 実行して失敗を確認** — Run: `npm test` / Expected: FAIL(モジュールが見つからない)
- [ ] **Step 4: 実装する** — 乱数の消費順は「会心判定 → 乱数幅」の2回で固定(テストが依存する)。`amount = max(1, round(生ダメージ × elem × mult × (crit ? 1.5 : 1) × (varianceMin + (1-varianceMin) × rng())))`
- [ ] **Step 5: 実行して成功を確認** — Run: `npm test` / Expected: PASS
- [ ] **Step 6: Commit** — `git add -A && git commit -m "バトル: 土台・乱数・属性・ダメージ計算"`

---

### Task 2: キャラデータ形式・仮キャラ・整合チェック

**Files:**
- Create: `src/data/characters.js`, `src/data/validate.js`
- Test: `tests/data.test.js`

**Interfaces:**
- Consumes: `ELEMENTS`(Task 1)
- Produces:
  - `CHARACTERS: Record<string, CharTemplate>`(キーは `id`)
  - `FRIENDSHIPS: Array<{ pair: [friendId, friendId], skill: Skill }>`
  - `validateData(chars, friendships) => string[]`(問題の説明の配列。空なら正常)

```js
// CharTemplate
{ id: 'p1-sr', friend: 'p1', name: '仮A', rank: 'SR' | 'SSR', element: 'fire',
  base: { hp, mp, atk, def, spd, foc }, gaugeMax: 100,
  trait: 'reviveOnce' | 'poisonImmune' | 'counterChance' | 'firstStrike' | null,
  skills: [Skill, Skill, Skill, Skill] }   // skills[3] が必殺技

// Skill
{ name: '仮パンチ', kind: 'attack' | 'buff' | 'debuff' | 'poison' | 'guard' | 'counter' | 'gauge',
  target: 'enemy' | 'enemyAll' | 'ally' | 'allyAll' | 'self',
  power?: number,                  // attack / poison(毒付きの攻撃)
  mp: number,                      // skills[0] と必殺技は 0
  stat?: 'atk'|'def'|'spd'|'foc', mult?: number, turns?: number,   // buff / debuff
  chance?: number,                 // debuff / poison の基本命中率 0〜1
  amount?: number }                // gauge: 味方のゲージを増やす量
```

仮キャラ: 3人(p1〜p3)× SR/SSR = 6体。属性は p1 火・p2 水・p3 風。特性は6体で `reviveOnce` / `poisonImmune` / `counterChance` / `firstStrike` をすべて1回以上使う。SR は支援寄り(`gauge` 技か `buff` 技を持つ)、SSR は base が SR より高い。技の種類はすべて(`attack`/`buff`/`debuff`/`poison`/`guard`/`counter`/`gauge`)が6体のどこかに1回以上ある。範囲は `enemyAll` と `allyAll` を1回以上含める。友情技は `p1`–`p2` の1組(kind `attack`, target `enemyAll`)。

- [ ] **Step 1: 失敗するテストを書く**

```js
test('仮キャラのデータに問題がない', () => assert.deepEqual(validateData(CHARACTERS, FRIENDSHIPS), []));
test('検出: 技が4つでない', ...)        // skills を3つにしたコピーで、エラーが1件以上
test('検出: skills[0] の mp が 0 でない', ...)
test('検出: 必殺技の mp が 0 でない', ...)
test('検出: 未知の属性 / 未知の特性 / 未知の kind / 未知の target', ...)
test('検出: 友情技ペアが存在しない friend を指す', ...)
test('検出: id とキーが一致しない', ...)
test('仮キャラで全特性・全技種類が使われている', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: `validateData` と仮キャラを実装** — 仮キャラの数値は作り手に任せる(HP 300〜500、MP 30〜60、atk/def 50〜120、spd 40〜120、foc 20〜80 程度。素早さは6体すべて異なる値にする)
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "データ: キャラ形式・仮キャラ6体・整合チェック"`

---

### Task 3: 開始状態・コマンドの正規化・行動順

**Files:**
- Create: `src/battle/state.js`, `src/battle/commands.js`
- Test: `tests/commands.test.js`

**Interfaces:**
- Consumes: `CHARACTERS`, `FRIENDSHIPS`(Task 2)、`effectiveStat`, `pick`(Task 1)
- Produces:
  - `createBattle(teamA: Fighter[3], teamB: Fighter[3]) => BattleState`
    - `Fighter = { charId: string, stats: { hp, mp, atk, def, spd, foc } }`(育成・愛情度の補正後の値。工程8が作る)
    - `BattleState = { turn: 1, units: Unit[6], winner: null | 'A' | 'B' | 'draw' }`。ユニット ID は `A0,A1,A2,B0,B1,B2`。`hp`/`mp` は満タン、`gauge: 0`、`gaugeMax` はテンプレートから
  - `getUnit(state, id) => Unit | undefined`、`aliveUnits(state, side) => Unit[]`、`enemySide(side) => 'A'|'B'`
  - `canUseSkill(unit, skillIndex) => boolean`(技1は常に true、技2・3は `mp >= skill.mp`、必殺技は `gauge >= gaugeMax`)
  - `normalizeCommands(state, commands, rng) => Record<unitId, { skill: number, target: string | null }>`
    - 入力 `commands: Record<unitId, { skill, target }>`(両陣営分をまとめたもの)
    - 生きている全ユニットに1件ずつ返す。未指定・`skill` が 0〜3 以外・使えない技 → `{ skill: 0, target: ランダムな生存敵 }`
    - 対象が要るのに `target` が不正(存在しない・倒れている・味方/敵の取り違え)→ 該当側のランダムな生存ユニット。`self` / `enemyAll` / `allyAll` は `target: null`
  - `actionOrder(state, normalized, rng) => { specials: string[], normals: string[] }`
    - `specials`: 必殺技(skill 3)を選んだユニット、`normals`: それ以外。各リストは実効素早さの降順、同値は乱数で決める
    - `normals` では特性 `firstStrike` のユニットを素早さに関係なく先頭側に置く(先制同士は素早さ順)

- [ ] **Step 1: 失敗するテストを書く**

```js
test('createBattle: ID・満タン・ゲージ0・winner null', ...)
test('未指定のキャラは技1・生きている敵が対象', ...)   // A 側だけ指定、B 側の3体が skill 0 で対象が A の生存ユニット
test('時間切れの自動対象はランダム(シードで変わる)', ...)  // 複数シードで対象が1種類に固定されない
test('不正なコマンドは技1に置き換え', ...)
  // 範囲外の skill 7 / MP 不足の技2 / ゲージ不足の必殺技 / 存在しない target 'Z9' /
  // 倒れたユニットへの target / 倒れたユニット自身のコマンド(結果に含まれない)/ 敵への buff(target が味方に直る)
test('通常の技は実効素早さの高い順', ...)   // spd 100,50,80 / 90,60,70 → ['A0','B0','A2','B2','B1','A1']
test('素早さのバフが行動順に効く', ...)
test('必殺技は specials に分かれ、素早さ順', ...)
test('先制は通常フェーズで素早さより前', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "バトル: 開始状態・コマンド正規化・行動順"`

---

### Task 4: ターン処理の骨格(攻撃・対象の移し替え・ゲージ・勝敗)

**Files:**
- Create: `src/battle/effects.js`, `src/battle/turn.js`
- Test: `tests/turn.test.js`

**Interfaces:**
- Consumes: Task 1〜3 のすべて
- Produces:
  - `resolveTurn(state, commands, rng) => { state: BattleState, events: Event[] }`
    - `state` を `structuredClone` してから処理し、入力は書き換えない。`winner` が決まっている状態を渡されたら、何もせずそのまま返す
    - 順序: `normalizeCommands` → `actionOrder` → specials を順に実行 → normals を順に実行 → ターン終了処理(Task 5)→ `turn += 1`
    - 行動の直前に、行動者が倒れていたらスキップ。対象が倒れていたら同じ側の生存ユニットに移す(`pick`)。行動のたびに勝敗を判定し、決まったら残りの行動を捨てる
  - `applySkill(ctx, actor, skill, targetId, opts) => void`(`effects.js`。`ctx = { state, events, rng }`。このタスクでは `kind: 'attack'` だけ)
  - Event(構造化ログ。画面での文章化は工程5):
```js
{ type: 'action', actor, skillIndex, name }      // 行動開始
{ type: 'damage', actor, target, amount, crit, elem }   // elem は倍率(1.3 / 1 / 0.75)
{ type: 'faint', unit }
{ type: 'gauge', unit, value }                    // 増えた後の値
{ type: 'retarget', actor, from, to }
{ type: 'end', winner: 'A' | 'B' | 'draw' }
```
  - ゲージ: 攻撃者は対象1体ごとに `gauge.attack`(とどめなら代わりに `gauge.kill`)、被弾者は `gauge.hit`。上限 `gaugeMax`。必殺技を撃った本人のゲージは撃った時点で 0
  - MP: 技を使った時点で `skill.mp` を減らす

- [ ] **Step 1: 失敗するテストを書く**

```js
test('攻撃でHPが減り、damage イベントが出る', ...)
test('通常の技のイベント順が素早さ順', ...)  // action イベントの actor の並びが actionOrder と一致
test('全体攻撃は生きている敵全員に当たる', ...)
test('対象が先に倒れたら別の生存敵に移す(retarget)', ...)
  // B0 を A0(速い)と A1(遅い)が両方狙い、A0 で B0 が倒れる → A1 の damage は B1 か B2、retarget イベントあり
test('倒れたキャラは行動しない', ...)
test('相手が全滅したら残りの行動を捨て、winner が決まる', ...)   // end イベントが最後、以降の action なし
test('ゲージ: 攻撃 +20、被弾 +15、とどめ +40、上限で止まる', ...)
test('MP を消費する', ...)
test('入力の state を書き換えない', ...)     // 実行前の JSON 文字列と比較
test('決着後の state を渡すと何もしない', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "バトル: ターン処理の骨格"`

---

### Task 5: バフ・デバフ・毒・身代わり・カウンター構え・ターン終了処理

**Files:**
- Modify: `src/battle/effects.js`, `src/battle/turn.js`
- Test: `tests/effects.test.js`

**Interfaces:**
- Consumes: `applySkill`, `resolveTurn`(Task 4)
- Produces(`applySkill` の kind 追加と、イベント追加):
  - `buff` / `debuff`: `mods` に `{ stat, mult, turns }` を足す。debuff は命中判定あり → `{ type: 'mod', unit, stat, mult, turns }` / 外れたら `{ type: 'miss', actor, target }`
  - `poison`: `power` があればまずダメージ、続けて命中判定 → `status.poison = 3`(残りターン)→ `{ type: 'status', unit, status: 'poison', turns: 3 }`
  - 命中率 = clamp(`skill.chance` + (攻撃者 foc − 対象 foc) × `statusChanceFocus`, `statusChanceMin`, `statusChanceMax`)
  - `guard`: 自分に `guarding = true` → そのターン中、味方を狙った単体攻撃を自分が受ける → `{ type: 'cover', guard, for }`
  - `counter`: 自分に `countering = true` → そのターン中、単体攻撃を受けて生きていれば、攻撃者に `counterPower` で反撃 → `{ type: 'counter', unit, target }` の後に damage
  - `gauge`: 対象(味方)のゲージを `amount` 増やす
  - ターン終了処理: 毒のダメージ(最大HP × `poisonRatio`、`{ type: 'poison', unit, amount }`)→ 毒の残りターン −1 → `mods` の turns −1 して 0 を削除 → `guarding` / `countering` を false → 勝敗判定(両陣営全滅なら `'draw'`)

- [ ] **Step 1: 失敗するテストを書く**

```js
test('攻撃バフでダメージが増え、ターン経過で切れる', ...)
test('防御デバフで受けるダメージが増える / 外れたら miss', ...)  // rng で命中・外れを作り分ける
test('毒: ターン終了時に最大HPの10%、3ターンで切れる', ...)
test('身代わり: 味方への単体攻撃を身代わりが受ける、全体攻撃は受けない', ...)
test('カウンター構え: 単体攻撃を受けると反撃する', ...)
test('ゲージ技: 味方のゲージが増える(上限まで)', ...)
test('毒で両陣営が同じターンに全滅したら draw', ...)
test('命中率は下限0.1・上限0.95に収まる', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "バトル: バフ・デバフ・毒・身代わり・カウンター"`

---

### Task 6: 必殺技・連携・友情技

**Files:**
- Modify: `src/battle/turn.js`
- Test: `tests/special.test.js`

**Interfaces:**
- Consumes: `actionOrder` の `specials`(Task 3)、`FRIENDSHIPS`(Task 2)
- Produces:
  - specials フェーズで、側ごとに「このターンに撃った必殺技の数 n」を数え、n 発目の攻撃に `BALANCE.combo[n-1]` を `opts.mult` として掛ける(4発目以降はない。3人が最大)
  - n ≥ 2 の必殺技の直前に `{ type: 'combo', side, count: n, mult }`
  - 友情技: 撃つユニットの `friend` と、同じ側で同じターンに既に撃ったユニットの `friend` が `FRIENDSHIPS` のペアなら、技を友情技に差し替える。友情技にも連携倍率を掛ける。1ターンに同じペアは1回だけ → `{ type: 'friendship', units: [先, 後], name }`
  - 撃つ前に倒れていたらスキップ(その場合は撃った数に数えない)

- [ ] **Step 1: 失敗するテストを書く**

```js
test('必殺技は通常の技より先に、素早さ順で処理される', ...)
  // 遅いキャラの必殺技の action が、速いキャラの通常技の action より先
test('ゲージ不足の必殺技は技1になる', ...)
test('同じ側の2人が必殺技 → combo イベント、2発目のダメージが単独より大きい', ...)
  // 同じユニット・同じ対象・同じ rng で「単独で撃つ」と「2発目に撃つ」を比べる
test('3人目は 1.5倍', ...)
test('相手側の必殺技は連携に数えない', ...)
test('友情ペアが同じターンに必殺技 → 2発目が友情技に変わる', ...)
test('友情ペアでない2人は友情技にならない(連携のみ)', ...)
test('必殺技を撃つとゲージが0になる', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "バトル: 必殺技・連携・友情技"`

---

### Task 7: 特性

**Files:**
- Create: `src/battle/traits.js`
- Modify: `src/battle/effects.js`, `src/battle/commands.js`(先制は Task 3 で済み。確認のみ)
- Test: `tests/traits.test.js`

**Interfaces:**
- Consumes: `applySkill` 内のダメージ適用・状態異常付与
- Produces(すべて `{ type: 'trait', unit, trait }` イベントを出してから効果):
  - `reviveOnce`: HP が 0 になったとき、未使用なら HP = 最大HP × `reviveRatio`(切り上げ)で立ち上がり `traitUsed = true`。faint は出さない
  - `poisonImmune`: 毒の付与を受けない(命中判定より前に止める)
  - `counterChance`: 単体攻撃を受けて生きていれば、20%(`BALANCE.counterTraitChance = 0.2` を balance.js に追加)で反撃
  - `firstStrike`: 行動順で使う(Task 3)。発動時に trait イベントを出す
  - カウンター(構え・特性とも)による攻撃は、カウンターを発動させない

- [ ] **Step 1: 失敗するテストを書く**

```js
test('1度だけ復活: 1回目は HP30% で立ち上がり、2回目は倒れる', ...)
test('毒無効: 毒が付かず trait イベントが出る', ...)
test('確率カウンター: 当たり(rng 小)で反撃、外れで反撃なし', ...)
test('先制: 遅くても通常フェーズで先に動き、trait イベントが出る', ...)
test('カウンター同士でも反撃は1回で止まる', ...)
test('復活 + 毒: 毒で倒れても復活する', ...)
```
- [ ] **Step 2: 実行して失敗を確認** — `npm test` / FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 実行して成功を確認** — `npm test` / PASS
- [ ] **Step 5: Commit** — `git commit -m "バトル: 特性"`

---

### Task 8: 通しの対戦テスト(不変条件)

**Files:**
- Test: `tests/simulation.test.js`

**Interfaces:**
- Consumes: `createBattle`, `resolveTurn`, `CHARACTERS`, `makeRng`

- [ ] **Step 1: テストを書く**

```js
// シード 1〜200 で、仮キャラ6体から3体ずつ編成し、毎ターン乱数で(不正なものも混ぜて)コマンドを作り、決着まで回す
test('どのシードでも200ターン以内に決着し、例外を出さない', ...)
test('毎ターン: 0 <= hp <= 最大HP、0 <= mp、0 <= gauge <= gaugeMax、alive は hp > 0 と一致', ...)
test('倒れたユニットは action を出さない・damage を受けない', ...)
test('JSON 往復した state から続けても、同じシードなら同じ結果', ...)
test('入力の state は書き換えられない', ...)
test('end イベントは決着ターンに1回だけで、state.winner と一致', ...)
```
- [ ] **Step 2: 実行** — `npm test` / 通れば PASS。落ちたら該当タスクのモジュールを直す(テストを緩めない)
- [ ] **Step 3: Commit** — `git commit -m "テスト: 通しの対戦シミュレーション"`
