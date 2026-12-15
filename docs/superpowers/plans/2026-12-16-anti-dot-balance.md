# 継続ダメージまわりのバランス調整 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** まつむら SSR・やまぐち・うすくら・なかた SSR・おがた SSR の技と特性を設計どおりに変え、継続ダメージで戦う編成が成り立つようにする。

**Architecture:** バトルの仕組み(src/battle)に新しい技の種類・印・特性を足し、キャラのデータ(src/data/characters.js)をそれに乗せ替える。使われなくなる「作用・反作用(reaction)」と特性「身代わり(decoy)」は仕組みごと消す(「浄化(cleanse)」はテスト用の仮キャラが使うので残す)。説明文・記録・演出・ルールブック・CPU の考え方を新しい中身にそろえ、最後に自動対戦で前後を比べる。

**Tech Stack:** 素の JavaScript(ES modules)、テストは `node --test`(`npm test`)

**Spec:** `docs/superpowers/specs/2026-12-16-anti-dot-balance-design.md`

## Global Constraints

- ステータス・育成の数値は変えない(セーブデータの移行は不要)
- 乾杯で半分にするのは毒(poison)とやけど(burn)だけ。電気・打撲・食撃は変えない。一度半分にしたものは二度と半分にしない
- 乾杯の説明「毒・やけどの効果量を半減する(重ねがけ不可)」、記録「〇〇の毒・やけどの効果量が半減した」
- 予習済み: 試合開始時、味方全員(やまぐち自身を含む)の必殺ゲージ +20(上限まで)
- 触媒 MP 25・敵1体・すべての種類の継続ダメージをその場でもう1回分。残りターンは減らない
- 乗り換え上手: ターンの始めに、自分の弱体(倍率 < 1 の強化・弱体)と回復無効の中からランダムに1つ解く。ランダムはバトルの乱数(rng)。解けるものが無いときは乱数を使わない(ほかの試合の再現性を変えない)
- 劇薬: 連携ボーナスで、敵の継続ダメージの残り +1 ターン(SSR は敵全体、SR は必殺技を当てた敵1体)
- カフェイン中毒: カフェインチャージを使うたびに +1、3回目で効果のあと中毒 = 自分に回復無効 2 ターン、カウント 0 に戻る。記録「なかたはカフェイン中毒になった」。バトル画面に「カフェイン n/3」
- 死ぬ気でかばう: MP 10・必ず先に構える・単体攻撃と全体攻撃(attack / poison の技)をかばう・かばった分は ×1.2(自分の分は ×1)。追加効果もおがたに付く。SR のかばうは変えない
- 発勁: MP 15・敵1体・威力 130・防御を無視(会心はふつう)
- 食べ放題スタンピード: 敵全体に食撃 2 ターン(必ず)を追加
- 天才の方程式: 回復無効 3 → 2 ターン。やまぐち SR の連携ボーナスの名前「予習済み」→「ノート共有」
- 通信対戦の決めごとが変わるので PROTOCOL を 6 → 7 に上げる(古い版同士でつながらないように)

## Review Focus

1. 死ぬ気でかばうの構えの味方が全体攻撃でかばったとき、追加効果(継続ダメージなど)が元の相手に付いてしまう(also の処理は `noCover` で元の相手を狙い直すため) → Task 1 のテスト「全体攻撃の追加効果もおがたに付く」で押さえる
2. 死ぬ気でかばうのおがたが倒れた後の全体攻撃が、倒れたおがたに向く → Task 1 のテスト(かばう側が倒れていたら、残りは元の相手が受ける)
3. 半減済みの毒に、乾杯をもう一度使うと4分の1になる → Task 1 のテスト
4. 乗り換え上手で解けるものが無いのに乱数を消費して、同じ種(seed)の試合の流れが変わる → Task 2 のテスト
5. カフェインの数がバトル画面の詳細で変わっても描き直されない(詳細は状態のキーが変わったときだけ描き直す) → Task 4 でキーに `caffeine` を足す

---

### Task 1: 技の新しい仕組み(半減・防御無視・触媒・劇薬・死ぬ気でかばう)

**Files:**
- Modify: `src/battle/effects.js`(`applySkill` の各 case、`coverTarget`、`endOfTurn` の継続ダメージ処理を関数に切り出して触媒と共用)
- Modify: `src/battle/damage.js`(`calcDamage` の `opts.pierce`)
- Modify: `src/battle/state.js`(`makeUnit` に `guardWide: false`)
- Modify: `src/data/balance.js`(`softenKinds: ['poison', 'burn']`)
- Test: `tests/rules-v4.test.js`(新規。ヘッダは `tests/rules-v3.test.js` と同じ形: `mid`・`ctxOf`・`tough`。import は `battle`・`fighter`・`unit`(helpers.js)、`createBattle`・`getUnit`(state.js)、`resolveTurn`、`applySkill`、`calcDamage`、`makeRng`(rng.js)、`CHARACTERS`、`validateData`)

**Interfaces:**
- Produces(技データの書き方。Task 3 が使う):
  - 回復技の `soften: true` … 対象の毒・やけどで `halved` の無いものを `dmg = Math.max(1, Math.round(dmg / 2))`、`halved: true` にする。1つでも半分にしたらイベント `{ type: 'soften', unit, dots }`(dots は `dotsOf(t)`)
  - 攻撃技の `pierce: true` … `dealDamage` → `calcDamage(..., { pierce: true })` で相手の防御を 0 として計算
  - 新 kind `'catalyst'`(target `'enemy'`)… 対象の継続ダメージそれぞれを、ターン終わりと同じ計算(タフネスの倍率・食撃の回復込み)で今すぐ与える。イベントは `{ type: 'dot', unit, kind, amount, hp, dots }`(dots は残りターンを減らさない今の一覧)。何も無ければ `{ type: 'noEffect', actor }`
  - 新 kind `'extendDots'`(`amount`: 増やすターン数)… 対象の継続ダメージの `turns += amount`。1つでもあればイベント `{ type: 'extend', unit, dots }`
  - かばう技の `wide: true` … 構えたときに `t.guardWide = true`(`endOfTurn` で false に戻す)。相手の `target: 'enemyAll'` の attack / poison の技で、構えたキャラ以外への1回ずつをそのキャラが代わりに受け(`{ type: 'cover', guard, for }`)、ダメージに `guardMult` を掛ける。構えたキャラ自身の分は ×1。追加効果(also)も同じく代わりに受ける
  - `export function dotTick(ctx, u, d)`(effects.js 内部用でよい)… 継続ダメージ1つ分を与える。`endOfTurn` と触媒が共用

- [ ] **Step 1: 失敗するテストを書く**(`tests/rules-v4.test.js`)

```js
test('半減: 毒・やけどだけ半分、重ねがけ不可、あとからの毒は元の強さ', () => {
  const s = battle(); const u = getUnit(s, 'A1');
  u.dots = [{ kind: 'poison', dmg: 50, turns: 3, from: 'B0' }, { kind: 'burn', dmg: 41, turns: 2, from: 'B0' }, { kind: 'shock', dmg: 30, turns: 3, from: 'B0' }];
  const sk = { name: '乾杯', kind: 'heal', target: 'allyAll', ratio: 0.1, mp: 0, soften: true };
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), sk, null);
  assert.deepEqual(u.dots.map(d => d.dmg), [25, 21, 30]);
  assert.ok(ctx.events.some(e => e.type === 'soften' && e.unit === 'A1'));
  assert.ok(!ctx.events.some(e => e.type === 'soften' && e.unit === 'A2'));   // 何もかかっていない味方には出さない
  u.dots.push({ kind: 'poison', dmg: 50, turns: 3, from: 'B0' });
  applySkill(ctxOf(s), getUnit(s, 'A0'), sk, null);
  assert.deepEqual(u.dots.map(d => d.dmg), [25, 21, 30, 25]);
});

test('防御無視(pierce): 防御が高くても防御 0 と同じダメージ', () => {
  const a = unit({ stats: { atk: 100 } }), hard = unit({ id: 'B0', stats: { def: 300 } }), soft = unit({ id: 'B0', stats: { def: 0 } });
  const r = () => 0.99;   // 会心なし・乱数幅いっぱい
  assert.equal(calcDamage(a, hard, 130, r, { pierce: true }).amount, calcDamage(a, soft, 130, r).amount);
});

test('触媒: 継続ダメージをその場でもう1回、残りターンは減らない。無ければ何も起きない', () => {
  const s = battle(); const t = getUnit(s, 'B0'); const hp = t.hp;
  t.dots = [{ kind: 'poison', dmg: 50, turns: 3, from: 'A1' }, { kind: 'shock', dmg: 30, turns: 2, from: 'A1' }];
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), { name: '触媒', kind: 'catalyst', target: 'enemy', mp: 25 }, 'B0');
  assert.equal(t.hp, hp - 80);
  assert.deepEqual(t.dots.map(d => d.turns), [3, 2]);
  const c2 = ctxOf(s);
  applySkill(c2, getUnit(s, 'A0'), { name: '触媒', kind: 'catalyst', target: 'enemy', mp: 25 }, 'B1');
  assert.ok(c2.events.some(e => e.type === 'noEffect'));
});

test('劇薬(extendDots): 継続ダメージの残り +1', () => {
  const s = battle(); const t = getUnit(s, 'B0');
  t.dots = [{ kind: 'shock', dmg: 30, turns: 3, from: 'A0' }, { kind: 'poison', dmg: 20, turns: 1, from: 'A0' }];
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'A0'), { name: '劇薬', kind: 'extendDots', target: 'enemyAll', amount: 1, mp: 0 }, null);
  assert.deepEqual(t.dots.map(d => d.turns), [4, 2]);
  assert.ok(ctx.events.some(e => e.type === 'extend' && e.unit === 'B0'));
});

test('死ぬ気でかばう: 全体攻撃の味方の分をすべて受け、かばった分だけ ×1.2', () => {
  const s = battle([{ stats: { hp: 99999 } }, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.2; g.guardWide = true;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'B0'), { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0 }, null);
  const hits = ctx.events.filter(e => e.type === 'damage');
  assert.deepEqual(hits.map(e => e.target), ['A0', 'A0', 'A0']);
  assert.equal(ctx.events.filter(e => e.type === 'cover').length, 2);
  const own = hits[0].amount;   // 並びは味方の順(A0 自身の分が先)
  for (const e of hits.slice(1)) assert.ok(Math.abs(e.amount - own * 1.2) <= 1);
});

test('死ぬ気でかばう: 全体攻撃の追加効果もおがたに付く', () => {
  const s = battle([{ stats: { hp: 99999 } }, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.2; g.guardWide = true;
  const sk = { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0, also: [{ name: 'y', kind: 'poison', dot: 'shock', target: 'enemyAll', chance: 1, sure: true, mp: 0 }] };
  applySkill(ctxOf(s), getUnit(s, 'B0'), sk, null);
  assert.equal(g.dots.length, 3);
  assert.equal(getUnit(s, 'A1').dots.length + getUnit(s, 'A2').dots.length, 0);
});

test('死ぬ気でかばう: 構えたキャラが倒れたら、残りの分は元の相手が受ける', () => {
  const s = battle([{ stats: { hp: 1 } }, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.2; g.guardWide = true;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'B0'), { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0 }, null);
  assert.ok(ctx.events.some(e => e.type === 'damage' && e.target === 'A1'));
});

test('ふつうのかばう(wide なし)は全体攻撃をかばわない', () => {
  const s = battle([{}, tough, tough]);
  const g = getUnit(s, 'A0'); g.guarding = true; g.guardMult = 1.3;
  const ctx = ctxOf(s);
  applySkill(ctx, getUnit(s, 'B0'), { name: 'x', kind: 'attack', target: 'enemyAll', power: 100, mp: 0 }, null);
  assert.equal(ctx.events.filter(e => e.type === 'cover').length, 0);
});
```

(`battle()` の既定キャラ p2-sr の特性は毒無効なので、毒を足すテストは `dots` を直接書き換えている。死ぬ気でかばうの追加効果のテストは電気を使う)

- [ ] **Step 2: 失敗を確かめる** — Run: `node --test tests/rules-v4.test.js` / Expected: 上の8件が FAIL

- [ ] **Step 3: 実装する**
  - `calcDamage`: `const def = opts.pierce ? 0 : effectiveStat(defender, 'def')`。`dealDamage` は `opts` をそのまま渡しているので、`applySkill` の attack で `skill.pierce` を `hit` に入れる
  - `endOfTurn` の継続ダメージ1つ分(タフネス倍率・イベント・`applyHpLoss`・食撃の回復)を `dotTick(ctx, u, d, dotsAfter)` に切り出し、触媒は `dotsAfter = dotsOf(u)`(減らさない一覧)で呼ぶ。触媒で倒したときのゲージは `endOfTurn` と同じく付けない
  - 全体攻撃のかばう: `applySkill` のループで、`skill.target === 'enemyAll'` かつ attack / poison のとき、`t0` 以外の生きている `guardWide` の味方がいれば `t = guard`・`takeMult = guard.guardMult`。追加効果の再帰(`noCover: sameKind`)でも全体のかばうは効かせる(`noCover` は単体のかばいだけを止める)。追加効果では `cover` イベントを重ねて出さない
  - `endOfTurn` で `u.guardWide = false`

- [ ] **Step 4: 通るのを確かめる** — Run: `npm test` / Expected: 全件 PASS(既存のテストも含む)

- [ ] **Step 5: コミット** — `git add src/battle tests/rules-v4.test.js src/data/balance.js` → `git commit -m "バトル: 毒・やけどの半減・防御無視・触媒・劇薬・全体攻撃もかばう構え"`

---

### Task 2: ターン単位の仕組み(予習済み・乗り換え上手・カフェイン中毒)

**Files:**
- Modify: `src/battle/state.js`(`makeUnit` に `caffeine: 0`。`createBattle` で予習済み)
- Modify: `src/battle/turn.js`(`resolveTurn` の最初に乗り換え上手、`act` でカフェイン)
- Modify: `src/data/balance.js`(`preparedGauge: 20, caffeineLimit: 3, caffeineBlockTurns: 2`)
- Test: `tests/rules-v4.test.js`

**Interfaces:**
- Consumes: なし(Task 1 と独立)
- Produces:
  - 特性 `'prepared'`(予習済み): `createBattle` の最後に、その側に生きている `prepared` のキャラがいれば同じ側の全員の `gauge = Math.min(gaugeMax, gauge + BALANCE.preparedGauge)`。イベントは出さない(開始時のゲージとして見える)。同じ側に2人いても1回だけ
  - 特性 `'transfer'`(乗り換え上手): `resolveTurn` のサドンデスの知らせの後、行動の前。生きている `transfer` のキャラごとに、候補 = `mods` のうち `mult < 1` のもの + (`healBlock > 0` なら回復無効)。候補があれば `rng()` で1つ選んで外し、イベント `{ type: 'trait', unit, trait: 'transfer', removed }`(`removed` は `{ stat, mult }` か `'healBlock'`)。候補が無ければ乱数を使わない
  - 技の `caffeine: true`: `act` で `applySkill` の後、`u.caffeine += 1`、イベント `{ type: 'caffeine', unit, count }`。`count >= BALANCE.caffeineLimit` なら `u.caffeine = 0`、`u.healBlock = Math.max(u.healBlock, BALANCE.caffeineBlockTurns)`、イベント `{ type: 'caffeine', unit, count: 0, addicted: true }` と `{ type: 'status', unit, status: 'healBlock', turns }`

- [ ] **Step 1: 失敗するテストを書く**

```js
test('予習済み: 開始時に味方全員の必殺ゲージ +20、相手は 0', () => {
  const t = createBattle([fighter({ charId: 'yamaguchi-sr' }), fighter({}), fighter({})], [fighter({}), fighter({}), fighter({})]);
  assert.deepEqual(t.units.filter(u => u.side === 'A').map(u => u.gauge), [20, 20, 20]);
  assert.deepEqual(t.units.filter(u => u.side === 'B').map(u => u.gauge), [0, 0, 0]);
});

test('乗り換え上手: ターンの始めに弱体か回復無効をランダムに1つ解く', () => {
  const s = battle();
  const u = getUnit(s, 'A0'); u.trait = 'transfer';
  u.mods = [{ stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'spd', mult: 0.8, turns: 2 }]; u.healBlock = 2;
  const cmds = { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  const r = resolveTurn(s, cmds, () => 0.99);   // 候補 [速さ×0.8, 回復無効] の後ろ = 回復無効
  const ev = r.events.find(e => e.type === 'trait' && e.trait === 'transfer');
  assert.equal(ev.removed, 'healBlock');
  const a0 = getUnit(r.state, 'A0');
  assert.ok(a0.mods.some(m => m.stat === 'atk'));   // 強化は解かない
  assert.ok(a0.mods.some(m => m.stat === 'spd'));
});

test('乗り換え上手: 解けるものが無ければ乱数を使わない', () => {
  const cmds = { A0: { skill: 0, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  const plain = battle(), withTrait = battle();
  getUnit(withTrait, 'A0').trait = 'transfer';
  const a = resolveTurn(plain, cmds, makeRng(7)), b = resolveTurn(withTrait, cmds, makeRng(7));
  assert.deepEqual(b.events.filter(e => e.type === 'damage').map(e => e.amount), a.events.filter(e => e.type === 'damage').map(e => e.amount));
});

test('カフェイン: 3回目で効果のあと中毒(回復無効2ターン)、数は0に戻る', () => {
  let s = battle([{ charId: 'nakata-ssr', stats: { hp: 99999, mp: 999 } }, tough, tough], [tough, tough, tough]);
  getUnit(s, 'A0').mp = 999;
  const cmds = { A0: { skill: 2, target: 'B0' }, A1: { skill: 0, target: 'B0' }, A2: { skill: 0, target: 'B0' }, B0: { skill: 0, target: 'A1' }, B1: { skill: 0, target: 'A1' }, B2: { skill: 0, target: 'A1' } };
  for (const n of [1, 2]) { s = resolveTurn(s, cmds, mid).state; assert.equal(getUnit(s, 'A0').caffeine, n); }
  const r = resolveTurn(s, cmds, mid);
  assert.ok(r.events.some(e => e.type === 'caffeine' && e.addicted));
  const i = r.events.findIndex(e => e.type === 'caffeine' && e.addicted), j = r.events.findIndex(e => e.type === 'status' && e.unit === 'B0');
  assert.ok(j < i, 'やけどが先、中毒が後');
  assert.equal(getUnit(r.state, 'A0').caffeine, 0);
  assert.equal(getUnit(r.state, 'A0').healBlock, 1);   // 2 を付けて、このターンの終わりに 1 減った
});
```

(Task 3 より前に走らせると予習済み・カフェインのテストはキャラデータが無いので落ちる。Step 4 の確認は Task 3 の後でよい。乗り換え上手のテストだけはここで通す)

- [ ] **Step 2: 失敗を確かめる** — Run: `node --test tests/rules-v4.test.js` / Expected: 上の4件が FAIL

- [ ] **Step 3: 実装する**(Interfaces のとおり)

- [ ] **Step 4: 乗り換え上手の2件が通るのを確かめる** — Run: `node --test tests/rules-v4.test.js` / Expected: 乗り換え上手の2件 PASS

- [ ] **Step 5: コミット** — `git commit -m "バトル: 特性 予習済み・乗り換え上手、カフェイン中毒"`

---

### Task 3: キャラのデータの乗り換えと、使わなくなる仕組みの削除

**Files:**
- Modify: `src/data/characters.js`
- Modify: `src/data/validate.js`(`TRAITS` に `'prepared', 'transfer'` を足し `'decoy'` を消す。`KINDS` に `'catalyst', 'extendDots'` を足し `'reaction'` を消す。`extendDots` は `amount` が正の数)
- Modify: `src/battle/effects.js`・`src/battle/ai.js`・`src/data/balance.js`(`decoy*` の3つ)・`src/battle/commands.js` のコメント … reaction と decoy の処理を消す(`last: true` で最後に動く仕組みは残す)
- Modify: `src/net/protocol.js`(`PROTOCOL = 7`、コメントに「7: 継続ダメージまわりの調整(2026-12-16)」)
- Modify: `tests/rules-v3.test.js`(身代わりのテストを消す)・`tests/data.test.js` ほか、消した仕組みを見ている既存テスト
- Test: `tests/rules-v4.test.js`

**Interfaces:**
- Consumes: Task 1(`soften`・`pierce`・`catalyst`・`extendDots`・`wide`)、Task 2(`prepared`・`transfer`・`caffeine`)

変えるデータ(spec の値そのまま):
- `matsumura-ssr`: skills[1] = `atk('発勁', 130, 'enemy', 15)` に `pierce: true`。skills[2] の `cure: true` → `soften: true`
- `ogata-ssr`: skills[1] = `{ ...guard('死ぬ気でかばう'), first: true, takeMult: 1.2, wide: true }`。skills[3] の also に `dot('食べ放題', 'devour', 'enemyAll', 1, 0, { sure: true, turns: 2 })` を足す
- `yamaguchi-sr` / `-ssr`: trait `'prepared'`。SR の連携ボーナスの gauge の名前 `'ノート共有'`(text の「必殺ゲージ +15」はそのまま)。SSR skills[3] の `healBlock('論破', 'enemyAll', 2)`
- `usukura-sr` / `-ssr`: trait `'transfer'`。SSR skills[2] = `{ name: '触媒', kind: 'catalyst', target: 'enemy', mp: 25 }`。連携ボーナス: SSR `combo(..., '劇薬(敵全体の継続ダメージが1ターン長く続く)', { name: '劇薬', kind: 'extendDots', target: 'enemyAll', amount: 1, mp: 0 })`、SR は同じで `target: 'enemy'`・text「敵1体」
- `nakata-ssr`: skills[2](カフェインチャージ)に `caffeine: true`

- [ ] **Step 1: 失敗するテストを書く**

```js
test('データ: 調整後の技と特性', () => {
  const C = CHARACTERS;
  assert.deepEqual([C['matsumura-ssr'].skills[1].name, C['matsumura-ssr'].skills[1].power, C['matsumura-ssr'].skills[1].mp, C['matsumura-ssr'].skills[1].pierce], ['発勁', 130, 15, true]);
  assert.equal(C['matsumura-ssr'].skills[2].soften, true);
  assert.ok(!C['matsumura-ssr'].skills[2].cure);
  assert.deepEqual([C['ogata-ssr'].skills[1].name, C['ogata-ssr'].skills[1].takeMult, C['ogata-ssr'].skills[1].wide, C['ogata-ssr'].skills[1].mp], ['死ぬ気でかばう', 1.2, true, 10]);
  assert.ok(C['ogata-ssr'].skills[3].also.some(a => a.dot === 'devour' && a.sure && a.turns === 2 && a.target === 'enemyAll'));
  for (const r of ['sr', 'ssr']) { assert.equal(C['yamaguchi-' + r].trait, 'prepared'); assert.equal(C['usukura-' + r].trait, 'transfer'); }
  assert.equal(C['yamaguchi-ssr'].skills[3].also.find(a => a.kind === 'healBlock').turns, 2);
  assert.equal(C['yamaguchi-sr'].skills[3].combo.also[0].name, 'ノート共有');
  assert.deepEqual([C['usukura-ssr'].skills[2].kind, C['usukura-ssr'].skills[2].mp], ['catalyst', 25]);
  assert.equal(C['usukura-ssr'].skills[3].combo.also[0].target, 'enemyAll');
  assert.equal(C['usukura-sr'].skills[3].combo.also[0].target, 'enemy');
  assert.equal(C['nakata-ssr'].skills[2].caffeine, true);
  assert.deepEqual(validateData(CHARACTERS), []);
});

```

- [ ] **Step 2: 失敗を確かめる** — Run: `node --test tests/rules-v4.test.js` / Expected: データのテストが FAIL

- [ ] **Step 3: データを変え、reaction・decoy を消す**

- [ ] **Step 4: 通るのを確かめる** — Run: `npm test` / Expected: 全件 PASS(Task 2 の予習済み・カフェインのテストも)。落ちた既存テストは、消した仕組み・変えたデータを見ているものだけ直す(仕組みが変わっていないのに落ちたら直さず原因を調べる)

- [ ] **Step 5: コミット** — `git commit -m "キャラ: まつむら・やまぐち・うすくら・なかた・おがたの技と特性を調整。作用・反作用と身代わりを削除。通信の版を7に"`

---

### Task 4: 説明・記録・演出・ルールブック・CPU

**Files:**
- Modify: `src/ui/describe.js`、`src/ui/log.js`、`src/ui/timeline.js`、`src/ui/battle-screen.js`、`src/ui/rulebook.js`、`src/ui/icons.js`、`src/battle/ai.js`
- Test: `tests/describe.test.js`、`tests/log.test.js`、`tests/timeline.test.js`、`tests/cpu.test.js`(あれば。無ければ rules-v4 に)

**Interfaces:**
- Consumes: Task 1・2 のイベント(`soften`・`extend`・`caffeine`・`trait: 'transfer'`)と技の印

決める文言:
- `describeSkill` 回復 + soften: 「{対象}のHPを最大の{n}%回復し、毒・やけどの効果量を半減する(重ねがけ不可)」。`skillSummary`: 「…回復・毒やけど半減」
- `describeSkill` attack + pierce: 「{対象}に威力{n}の攻撃(防御を無視)」。`skillSummary`: 「敵1体・威力130・防御無視」
- `describeSkill` catalyst: 「敵1体の継続ダメージ(毒・電気など)を、その場でもう1回受けさせる」。`skillSummary`: 「敵1体・継続ダメージをもう1回」
- `describeSkill` extendDots: 「{対象}の継続ダメージを{n}ターン長く続かせる」
- `describeSkill` guard + wide: 「このターン、他の味方への単体攻撃と全体攻撃(毒などの技も)を代わりに受ける。受けるダメージは1.2倍。この技は誰よりも先に動く」。`skillSummary`: 「最初に動いて味方を全体攻撃からもかばう」
- `describeSkill` caffeine: 末尾に「。3回使うとカフェイン中毒(自分が2ターン回復無効)」
- `traitInfo('prepared')`: `{ name: '予習済み', text: '試合開始時、味方全員の必殺ゲージが+20' }`(数は BALANCE から)。`traitInfo('transfer')`: `{ name: '乗り換え上手', text: 'ターンの始めに、自分の弱体(ステータスダウン)か回復無効をランダムに1つ解く' }`。`decoy` の行は消す
- 記録: soften「{名前}の毒・やけどの効果量が半減した」(まとめたコマ「味方N人の毒・やけどの効果量が半減した」)/ extend「{名前}の継続ダメージが長引いた」/ caffeine(addicted なし)「{名前}のカフェイン {n}/3」・addicted「{名前}はカフェイン中毒になった」/ trait transfer「{名前}の特性:乗り換え上手 {攻撃力ダウン|回復無効}を解いた」
- 演出(timeline): soften・extend は `dots` を patch(soften は aura up・se-heal、extend は aura down・se-debuff)。caffeine は `caffeine` を patch。transfer は mods / healBlock を patch
- バトル画面の詳細: `u.caffeine > 0` なら状態に「カフェイン {n}/3(3回で中毒: 2ターン回復無効)」。描き直しのキー(`battle-screen.js` の `key`)に `u.caffeine` を足す。カフェインチャージを持つキャラでは 0 でも「カフェイン 0/3」を出す
- ルールブック: かばうの節に死ぬ気でかばう、身代わり・作用反作用の節を消す、継続ダメージの節に半減・触媒・劇薬、特性一覧の `decoy` → `prepared`・`transfer`
- CPU(ai.js `value`): heal + soften は「味方に半減していない毒・やけどがあれば +25」(cure の +40 は cure の技だけ)/ catalyst は相手の中で継続ダメージの dmg 合計が最大の敵を狙い、値 = 合計 > 0 ? 60 + 合計 : 5 / guard + wide は今の guard の式に「相手に全体攻撃の技を持つ生きたキャラがいれば +20」

- [ ] **Step 1: 失敗するテストを書く** — describe(上の文言を `assert.equal` で、乾杯・発勁・触媒・死ぬ気でかばう・カフェインチャージ・予習済み・乗り換え上手)、log(soften・caffeine addicted・transfer の1行)、timeline(soften で dots が patch される)、ai(触媒は継続ダメージの多い敵を狙う: 敵 B1 だけ dots あり → target 'B1')
- [ ] **Step 2: 失敗を確かめる** — Run: `npm test` / Expected: 足したテストが FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめる** — Run: `npm test` / Expected: 全件 PASS
- [ ] **Step 5: ブラウザで1試合見る** — run スキルの手順でローカルを開き、CPU 戦で うすくら SSR・なかた SSR を入れて、触媒・カフェイン中毒・記録の文が出ることを確かめる
- [ ] **Step 6: コミット** — `git commit -m "説明・記録・演出・ルールブック・CPU を新しい技と特性に合わせる"`

---

### Task 5: 自動対戦で前後を比べる(コードは変えない)

- [ ] **Step 1:** Run: `node scripts/balance-sim.mjs 4000` を、調整前(scratchpad の `sim-before.txt`)と並べる
- [ ] **Step 2:** まつむら SSR・なかた SSR・うすくら・やまぐち・おがた SSR の勝率の変化と平均ターンをユーザーに報告する。継続ダメージが強くなりすぎている(うすくら SSR が SSR の中で飛び抜ける・平均ターンが大きく縮むなど)なら、数値の直し方(触媒 MP 30 など)を提案する。勝手に数値を変えない
