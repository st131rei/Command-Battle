# バトル画面: テンポ・相手の札・行動中キャラ・詳細表示・制限時間 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 作戦を考えられるだけの情報(Lv・ステータス・技の効果・状態・相手のゲージ)を画面に出し、声の長さに合わせたテンポと 180 秒の制限時間にする。

**Architecture:** 説明文は純粋関数 `src/ui/describe.js` で技・特性データから作る(テストで固める)。レベルは Fighter → unit に `level` として渡す。画面(`battle-screen.js` / `style.css`)はそれを並べるだけで、ブラウザで目視確認する。

**Tech Stack:** 素の HTML/CSS/JS(ES modules)、`node --test`

**Spec:** `docs/superpowers/specs/2026-12-13-battle-info-tempo-design.md`

## Global Constraints

- 声が鳴るコマは声の終わりまで待つ。上限 `VOICE_WAIT_MAX_MS = 6000`。×2 のときは special / faint / victory だけ待つ
- 声のないコマの長さは今のまま `{ lunge: 800, cutin: 1500, hit: 900, faint: 600, info: 700, end: 800 }`
- 被弾の声は、攻撃側が声を出した行動では鳴らさない(今のまま)
- `TURN_MS = 180000`
- `level` が無い・1 以上の整数でないときは 1
- 相手の選んだ技はどこにも出さない
- 写真の見た目はまねない。色・枠は今の style.css の流儀

## Review Focus

1. 相手のキャラの長押し: 相手の `picks` が詳細にも札にも出ないこと(画面の目視で確認。札の一番上の行は名前)
2. 強化と弱体が同じステータスに重なったとき: 詳細の「今の値」が `effectiveStat` と一致すること → Task 3 のテスト `statLines: 重なった倍率を掛け合わせる`
3. 追加効果(also)付きの技、cure 付きの回復: 説明に全部出ること → Task 3 のテスト
4. 古いページのゲストから level の無いチームが届いたとき: Lv1 として遊べること → Task 1 のテスト
5. スマホ横画面(例 844×390)で札の数字が読めること・切り欠きに隠れないこと → Task 4 の目視確認

---

### Task 1: レベルを Fighter → unit に渡す

**Files:**
- Modify: `src/battle/state.js`(makeUnit)、`src/game/teams.js`(fightersOf)
- Test: `tests/state.test.js`(新規)、`tests/teams.test.js`

**Interfaces:**
- Produces: `unit.level: number`(1 以上の整数)。Fighter = `{ charId, stats, level? }`

- [ ] **Step 1: 失敗するテストを書く**

```js
// tests/state.test.js
test('createBattle: level を unit に持たせ、無い・不正なら 1', () => {
  const st = createBattle(
    [{ ...fighter(), level: 12 }, { ...fighter(), level: 0 }, { ...fighter(), level: 'x' }],
    [fighter(), { ...fighter(), level: 2.5 }, { ...fighter(), level: 50 }]);
  assert.deepEqual(st.units.map(u => u.level), [12, 1, 1, 1, 1, 50]);
});
// tests/teams.test.js(既存の「fightersOf: 育成後のステータスを使う」に足す)
assert.equal(f[0].level, levelOf(s.roster['p1-sr'].exp).level);
assert.equal(f[1].level, 1);
```

- [ ] **Step 2:** `npm test` → 上の2件が FAIL
- [ ] **Step 3:** makeUnit に `level: Number.isInteger(f.level) && f.level >= 1 ? f.level : 1`。fightersOf に `level: levelOf(save.roster[id].exp).level`
- [ ] **Step 4:** `npm test` → 全件 PASS
- [ ] **Step 5:** コミット「バトル: キャラのレベルをバトルに渡す」

### Task 2: 制限時間 180 秒と、声の長さに合わせるテンポ

**Files:**
- Modify: `src/battle/session.js`(TURN_MS)、`src/ui/timeline.js`(push の waitVoice)
- Test: `tests/session.test.js`、`tests/timeline.test.js`

**Interfaces:**
- Consumes: なし。`buildTimeline(events, state, mySide, speed)` の beat.waitVoice の意味が変わる
- Produces: `beat.waitVoice = !!voice && (speed === 1 || WAIT_CUES.has(cue))`

- [ ] **Step 1: 失敗するテストを書く**

```js
// session.test.js
test('TURN_MS は 180 秒', () => assert.equal(TURN_MS, 180000));
// timeline.test.js: 既存の「必殺・倒れる・勝利は声を待つ(waitVoice)…」を置き換え
test('×1 は声のあるコマをすべて待つ、×2 は必殺・倒れる・勝利だけ', () => {
  const ev = [act('A0', 3), dmg('B0'), { type: 'faint', unit: 'B0' }, act('A1'), dmg('B1'), { type: 'end', winner: 'A' }];
  assert.deepEqual(buildTimeline(ev, s, 'A').map(x => x.waitVoice), [true, false, true, true, false, true]);
  assert.deepEqual(buildTimeline(ev, s, 'A', 2).map(x => x.waitVoice), [true, false, true, false, false, true]);
});
```

- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** 実装(session.js の値、timeline.js の push の1行)
- [ ] **Step 4:** `npm test` → PASS(既存のタイマー関連テストが 60000 を直書きしていたら TURN_MS 参照に直す)
- [ ] **Step 5:** コミット「バトル: 制限時間を180秒にし、声のあるコマは声の終わりまで待つ」

### Task 3: 説明文の純粋関数 `src/ui/describe.js`

**Files:**
- Create: `src/ui/describe.js`
- Test: `tests/describe.test.js`

**Interfaces:**
- Consumes: `BALANCE`(reviveRatio / counterTraitChance / regenRatio / counterPower)、`effectiveStat`(damage.js)
- Produces:
  - `TARGET_LABEL = { enemy: '敵1体', enemyAll: '敵全体', ally: '味方1体', allyAll: '味方全体', self: '自分' }`
  - `skillSummary(skill) → string`(技ボタンの1行)
  - `describeSkill(skill) → string`(詳細画面の文。追加効果は「。」でつなぐ)
  - `traitInfo(trait) → { name, text } | null`
  - `statLines(unit) → [{ key, label, base, now, mods: [{ mult, turns }] }]`(atk/def/spd/foc の順。now は `Math.round(effectiveStat)`)

- [ ] **Step 1: 失敗するテストを書く**(期待値がそのまま文言の仕様)

```js
test('skillSummary', () => {
  assert.equal(skillSummary(atk('x', 150)), '敵1体・威力150');
  assert.equal(skillSummary(heal('x', 'allyAll', 0.35, 0, { cure: true })), '味方全体・HP35%回復・毒治し');
  assert.equal(skillSummary(buff('x', 'allyAll', 'atk', 1.2)), '味方全体・攻撃×1.2');
  assert.equal(skillSummary(debuff('x', 'enemy', 'def', 0.7, 0.6)), '敵1体・防御×0.7・60%');
  assert.equal(skillSummary(poison('x', 'enemy', 0.6)), '敵1体・毒60%');
  assert.equal(skillSummary({ name: 'x', kind: 'guard', target: 'self', mp: 10 }), '味方をかばう');
  assert.equal(skillSummary({ name: 'x', kind: 'counter', target: 'self', mp: 10 }), '反撃の構え');
  assert.equal(skillSummary({ name: 'x', kind: 'gauge', target: 'ally', amount: 30 }), '味方1体・ゲージ+30');
  assert.equal(skillSummary(atk('x', 170, 'enemyAll', 0, [heal('y', 'self', 0.25)])), '敵全体・威力170 +回復');
});
test('describeSkill', () => {
  assert.equal(describeSkill(atk('x', 150)), '敵1体に威力150の攻撃');
  assert.equal(describeSkill(debuff('x', 'enemy', 'def', 0.7, 0.6)), '敵1体の防御を0.7倍にする(2ターン・基本確率60%、集中の差で上下)');
  assert.equal(describeSkill({ name: 'x', kind: 'guard', target: 'self', mp: 10 }), 'このターン、味方1体への単体攻撃を代わりに受ける');
  assert.equal(describeSkill({ name: 'x', kind: 'counter', target: 'self', mp: 10 }), 'このターン、攻撃を受けたら威力60で反撃');
  assert.equal(describeSkill(heal('x', 'allyAll', 0.5, 0, { cure: true, also: [buff('y', 'allyAll', 'def', 1.2)] })),
    '味方全体のHPを最大の50%回復し、毒を治す。味方全体の防御を1.2倍にする(2ターン)');
  assert.equal(describeSkill({ ...poison('x', 'enemy', 0.6), power: 80 }), '敵1体に威力80の攻撃。毒にする(3ターン・基本確率60%、集中の差で上下)');
});
test('traitInfo', () => {
  assert.deepEqual(traitInfo('reviveOnce'), { name: '一度だけ復活', text: '一度だけ、倒れてもHP30%で立ち上がる' });
  assert.equal(traitInfo('counterChance').text, '攻撃を受けると20%の確率で反撃する');
  assert.equal(traitInfo('regen').text, 'ターンの終わりにHPを最大の5%回復する');
  assert.ok(traitInfo('firstStrike') && traitInfo('poisonImmune'));
  assert.equal(traitInfo(null), null);
});
test('statLines: 重なった倍率を掛け合わせる', () => {
  const u = unit({ stats: { atk: 100, def: 80, spd: 50, foc: 10 }, mods: [{ stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'atk', mult: 0.7, turns: 1 }] });
  const atkLine = statLines(u)[0];
  assert.deepEqual(atkLine, { key: 'atk', label: '攻撃', base: 100, now: 84, mods: [{ mult: 1.2, turns: 2 }, { mult: 0.7, turns: 1 }] });
  assert.deepEqual(statLines(u).map(l => l.label), ['攻撃', '防御', '速さ', '集中']);
});
test('全キャラの全技で describeSkill / skillSummary が空でない文を返す', () => { /* CHARACTERS と友情技を総なめ */ });
```

(テスト内の `atk/heal/buff/debuff/poison` は characters.js と同じ形のオブジェクトを作る小さな関数をテストファイルに置く。毒のターン数 3 は effects.js の `POISON_TURNS` を export して使う)

- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** 実装。名前: reviveOnce 一度だけ復活 / poisonImmune 毒無効 / counterChance 反撃 / firstStrike 先制(「同じ速さの順番争いより先に、通常の技を出す」に相当する、actionOrder の動きどおりの文) / regen 再生
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** コミット「画面: 技・特性・ステータスの説明文を作る関数」

### Task 4: バトル画面(札・配置・技ボタン・キャラクター状況)

**Files:**
- Modify: `src/ui/battle-screen.js`、`style.css`

**Interfaces:**
- Consumes: Task 1 の `unit.level`、Task 3 の `skillSummary / describeSkill / traitInfo / statLines / TARGET_LABEL`、Task 2 の waitVoice(battle-screen は今のまま `b.waitVoice ? v : null` を渡すだけ)

- [ ] **Step 1: 札**: 敵も味方と同じ要素(`pick`, hp-num, hp, mp-num, mp, gauge)を作る。敵の `pick` 行は名前(`u.name`)を出し、`picker` を一切読まない。HP 数字は両方 `HP a/b`。顔の左上に `Lv{n}` の小さな札。`.unit.enemy` 専用の grid 指定をやめ、`.unit.ally` の見た目を `.unit` 共通にする
- [ ] **Step 2: 配置**: `.enemies` を `.allies` と同じ幅(left 1.5cqw, width 69cqw)・高さ約 37cqh で上段(top 12cqh)、`.line` を両段の間、`.hero` を right 0 / width 30cqw。選択中(`#battle:not(.playing) .hero`)は opacity .35、再生中は 1。lunge の向き(敵は下、味方は上)は今のまま
- [ ] **Step 3: 技ボタン**: 名前の下に `skillSummary(skill)` を小さな字で
- [ ] **Step 4: キャラクター状況**: `showDetail` を作り直す。見出し「キャラクター状況」、頭(顔・名前・レア度・Lv・「相手」印)、HP/MP/必殺のバー+数字、`statLines`(「攻撃 84(元100 ×1.2 あと2T ×0.7 あと1T)」の形)、特性(`traitInfo`。reviveOnce で traitUsed なら「使用済み」)、技4つ(名前・消費 MP か「ゲージ MAX で使える」・`describeSkill`)、状態(毒あとNT・かばう構え・反撃の構え・無ければ「なし」)。箱の中で縦スクロール、下に「閉じる」ボタン、外側タップでも閉じる
- [ ] **Step 5: 目視確認**: `npx serve` 等でローカル配信し、ブラウザを 844×390 にして練習モードで1試合。選択中・再生中・敵味方の長押しをスクリーンショットで確認(数字が読める・はみ出さない・相手の技が見えない)
- [ ] **Step 6:** `npm test` → PASS、コミット「バトル画面: 相手の札を味方と同じに、行動中キャラを右に、技の効果とキャラクター状況を表示」
