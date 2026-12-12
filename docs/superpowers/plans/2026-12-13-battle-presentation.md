# バトルの見た目・演出・音 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 工程5のバトル画面を、参考画像の配置・1行ログ・HP/MP の数字・動き/揺れ/数字/カットイン・×1/×2・声/BGM/効果音・ホーム画面に追加つきに作り直す(WBS 5b)。

**Architecture:** エンジン(`src/battle/`)は action イベントに残り MP を足すだけ。演出は「イベント列 → 時間つきの手順(beat)の列」に変える純粋関数 `buildTimeline` を新設して自動テストし、画面はその beat を順に再生するだけにする。音は `audio.js` に閉じ込め、設定の読み書きと声の優先度は純粋関数としてテストする。

**Tech Stack:** 素の HTML/CSS/ES modules(ビルドなし)、`node:test`(`npm test`)、HTMLAudioElement、Web App Manifest。

**Spec:** `docs/superpowers/specs/2026-12-13-battle-presentation-design.md`(親: `docs/superpowers/specs/2026-12-12-command-battle-design.md`)。受け入れ基準は Vault の `03_Projects/Command-Battle.md` の「見た目・演出・音」節。

## Global Constraints
- スマホ横持ち。844×390 と 667×320 で縦横スクロールなし。縦向きは「スマホを横にしてね」
- ビルドなし・外部ライブラリなし(PeerJS 以外)。サーバーなし(GitHub Pages)
- バトルエンジンの計算結果は変えない。足してよいのはイベントの項目だけ。既存テストは全部通したまま
- 素材の置き場所: 絵 `assets/chars/<charId>.png`、声 `assets/voice/<friend>/<cue>.mp3`、音 `assets/sound/<name>.mp3`、クレジット `assets/credits.txt`。**無いファイルはエラーを出さずに無視**(開発者向け画面の 404 記録は許容)
- 声の種類(cue): `select` `attack1` `attack2` `special` `damage1` `damage2` `heal` `faint` `victory`
- 効果音名: `se-tap` `se-decide` `se-hit` `se-hit-strong` `se-heal` `se-buff` `se-debuff` `se-faint` `se-cutin` `se-combo`。BGM 名: `bgm-home` `bgm-battle` `bgm-win` `bgm-lose`
- 同時に鳴る声は1つ。優先度: special > faint > victory > attack1/attack2 > damage1/damage2 > heal > select
- テンポ: ×1 で通常行動 約1.2秒(踏み込み 500ms + 被弾 700ms)、カットイン 1500ms。×2 で全て半分
- 見た目は独自(参考画像の枠・装飾・アイコン・用語をなぞらない)
- 画面の文言は日本語。コミットメッセージは日本語で「画面: …」「バトル: …」の形、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus
1. **素材が1つも無い**: 画像・声・音がすべて 404 でも、例外や未処理の Promise 拒否が出ず、再生が最後まで進んで次のターンに入れる(Task 3 にテスト)
2. **localStorage が壊れている・使えない**(不正な JSON、プライベートモードで例外): 設定は既定値になり、落ちない(Task 3 にテスト)
3. **ターンの途中で決着**(end イベント、勝者側の生存者、引き分け): 勝利の声は勝者側で生き残っているキャラ、引き分けなら声なし(Task 2 にテスト)
4. **順不同の選択と時間切れ**: 2人目→1人目の順で選んでも、時間切れで渡すコマンドに選び終えた分が全部入る。味方対象の技を選んでいる最中の味方タップは「対象を選ぶ」であって「選ぶキャラの切り替え」ではない(Task 4 にテスト)
5. **再生中のタップで飛ばす**: 飛ばした後の表示が resolved.state と一致し、タイマーや演出が二重に動かない(Task 6 の手動確認項目)

---

### Task 1: action イベントに残り MP を載せる

**Files:**
- Modify: `src/battle/turn.js:42-43`
- Test: `tests/turn.test.js`

**Interfaces:**
- Produces: `action` イベント = `{ type: 'action', actor, skillIndex, name, mp }`。`mp` は技の消費を引いた**後**の行動者の MP(必殺技は消費 0 なのでそのまま)

- [ ] **Step 1: 失敗するテストを書く**

```js
test('action イベントに消費後の MP が載る', () => {
  const s = battle([{ charId: 'p1-ssr' }, {}, {}]);
  const { events } = resolveTurn(s, { A0: { skill: 1, target: 'B0' } }, seq(0.5));
  const a = events.find(e => e.type === 'action' && e.actor === 'A0');
  assert.equal(a.mp, s.units[0].mp - 10); // 仮ストレート MP 10
});
```

- [ ] **Step 2: 実行して失敗を確認** — Run: `node --test tests/turn.test.js` / Expected: FAIL(`a.mp` が undefined)
- [ ] **Step 3: 実装** — `u.mp -= …` を action の push より前に移し、push に `mp: u.mp` を足す
- [ ] **Step 4: 全テスト** — Run: `npm test` / Expected: 全 PASS
- [ ] **Step 5: コミット** — `バトル: action イベントに残り MP を載せる`

---

### Task 2: 再生の手順(timeline)

**Files:**
- Create: `src/ui/timeline.js`
- Test: `tests/timeline.test.js`

**Interfaces:**
- Consumes: `formatEvent(e, state, mySide)`(`src/ui/log.js`)、Task 1 の `action.mp`
- Produces:
  - `export const BEAT_MS = { lunge: 500, cutin: 1500, hit: 700, faint: 600, info: 500, end: 800 }`
  - `export function buildTimeline(events, state, mySide, speed = 1) -> Beat[]`
    - `Beat = { ms, line: {text, kind} | null, fx: Fx[], patch: Patch[], voice: {friend, cue} | null, se: string | null }`
    - `Fx` = `{type:'lunge', unit}` | `{type:'cutin', unit, name, variant: 'special'|'combo'|'friendship'}` | `{type:'shake', unit}` | `{type:'number', unit, amount, kind: 'damage'|'crit'|'heal'|'poison'}` | `{type:'down', unit}` | `{type:'revive', unit}`
    - `Patch = { unit, set: { hp?, mp?, gauge?, alive?, mods?, status? } }`(set の値はその時点の完全な値)
    - `state` はターン開始時の状態。関数内で作業用の複製を持ち、patch と行の文章はその複製に対して作る(入力は変更しない)
  - `export function badgesOf(unit) -> string[]` — `mods` の各要素を `攻↑` `防↓` `速↑` `集↓` の形(stat: atk=攻, def=防, spd=速, foc=集。mult>1 で↑)、`status.poison > 0` なら `毒`。重複はまとめない(並び順は mods の順、毒は最後)

**イベント → beat の対応**(ms は ×1 の値。speed で割って `Math.round`)

| イベント | ms | fx | patch | voice | se |
|---|---|---|---|---|---|
| action(技1〜3) | lunge | lunge(actor) | actor の mp | actor の attack1/attack2(その呼び出し内で actor ごとに交互、最初は attack1) | なし |
| action(必殺 skillIndex 3) | cutin | cutin(actor, name, variant) | actor の mp | actor の special | variant が special なら se-cutin、それ以外は se-combo |
| combo / friendship | beat を作らない。直後の必殺 action の variant を combo / friendship にする(両方来たら friendship) | | | | |
| damage | hit | shake(target), number(amount, crit なら crit) | target の hp | target の damage1/damage2(target ごとに交互) | 会心か必殺中なら se-hit-strong、他は se-hit |
| poison | hit | shake, number(poison) | hp | なし | se-debuff |
| faint | faint | down | alive=false | unit の faint | se-faint |
| trait(hp あり=復活) | hit | revive, number(heal, 回復量 = 新 hp) | hp, alive=true | unit の heal | se-heal |
| mod | info | なし | unit の mods(末尾に追加) | mult>1 なら unit の heal、他はなし | mult>1 なら se-buff、他は se-debuff |
| status(poison) | info | なし | status.poison = turns | なし | se-debuff |
| gauge | 0 | なし | gauge | なし | なし |
| end | end | なし | なし | 勝者側で生存中(作業用複製で判定)の最初のキャラの victory。引き分けはなし | なし |
| miss / cover / counter / stance / trait(hp なし) | info | counter のみ lunge(unit) | なし | なし | なし |
| retarget・未知 | beat を作らない | | | | |

`line` は `formatEvent(e, 作業用複製, mySide)`(null ならそのまま null)。voice の `friend` は unit の `friend`。

- [ ] **Step 1: 失敗するテストを書く**(`battle()` ヘルパーで A0=p1-ssr。イベントは手で組む)

```js
test('通常の技: 踏み込み 500ms + 被弾 700ms、声は attack1 と damage1', () => {
  const b = buildTimeline([
    { type: 'action', actor: 'A0', skillIndex: 1, name: '仮ストレート', mp: 40 },
    { type: 'damage', actor: 'A0', target: 'B0', amount: 30, crit: false, elem: 1, hp: 390 },
  ], s, 'A');
  assert.deepEqual(b.map(x => x.ms), [500, 700]);
  assert.deepEqual(b[0].fx, [{ type: 'lunge', unit: 'A0' }]);
  assert.deepEqual(b[0].patch, [{ unit: 'A0', set: { mp: 40 } }]);
  assert.deepEqual(b[0].voice, { friend: 'p1', cue: 'attack1' });
  assert.deepEqual(b[1].fx, [{ type: 'shake', unit: 'B0' }, { type: 'number', unit: 'B0', amount: 30, kind: 'damage' }]);
  assert.equal(b[1].se, 'se-hit');
  assert.deepEqual(b[1].voice, { friend: 'p2', cue: 'damage1' });
});
test('同じキャラの2回目は attack2 / damage2', /* A0 が2回行動、B0 が2回被弾 */);
test('×2 で ms が半分', () => { /* 上と同じ入力・speed 2 → [250, 350] */ });
test('必殺はカットイン 1500ms・special の声・se-cutin、必殺中の被弾は se-hit-strong', ...);
test('連携の直後の必殺は variant combo、友情技なら friendship・se-combo、combo/friendship 自体は beat にならない', ...);
test('倒れる: down・alive=false・faint の声', ...);
test('復活(trait に hp): revive・回復の数字・heal の声・se-heal', ...);
test('強化は heal の声と se-buff、弱体は声なしで se-debuff、mods に積まれる', ...);
test('決着: 勝者側で生き残っているキャラの victory。先に倒れたキャラは選ばれない', ...);
test('引き分けの end は声なし', ...);
test('gauge は 0ms で patch だけ、retarget と未知のイベントは beat にならない', ...);
test('入力の state を書き換えない', ...);
test('badgesOf: 攻↑・防↓・毒', () => {
  assert.deepEqual(badgesOf({ mods: [{ stat: 'atk', mult: 1.2 }, { stat: 'def', mult: 0.7 }], status: { poison: 2 } }), ['攻↑', '防↓', '毒']);
  assert.deepEqual(badgesOf({ mods: [], status: { poison: 0 } }), []);
});
```

- [ ] **Step 2: 実行して失敗を確認** — Run: `node --test tests/timeline.test.js` / Expected: FAIL(モジュールが無い)
- [ ] **Step 3: `src/ui/timeline.js` を実装**(上の表どおり)
- [ ] **Step 4: 全テスト** — Run: `npm test` / Expected: 全 PASS
- [ ] **Step 5: コミット** — `画面: 演出の手順(イベント→beat)`

---

### Task 3: 音(設定・声の優先度・再生)

**Files:**
- Create: `src/ui/audio.js`
- Test: `tests/audio.test.js`

**Interfaces:**
- Produces:
  - `export const DEFAULT_SETTINGS = { bgm: 0.4, se: 0.6, voice: 0.8, muted: false, speed: 1 }`(speed は ×1/×2 の記憶。ここに同居させる)
  - `export function loadSettings(storage) -> Settings` — キー `cb-settings`。無い・不正な JSON・`storage.getItem` が例外 → `DEFAULT_SETTINGS` の複製。足りない項目は既定値で補い、数値は 0〜1 に丸め、speed は 1 か 2 以外なら 1
  - `export function saveSettings(storage, settings)` — 例外は握りつぶす
  - `export const VOICE_PRIORITY = { special: 6, faint: 5, victory: 4, attack1: 3, attack2: 3, damage1: 2, damage2: 2, heal: 1, select: 0 }`
  - `export function voiceWins(currentCue | null, nextCue) -> boolean` — 鳴っている声が無い、または next の優先度が current **以上**なら true
  - `export function createAudio({ settings, makeAudio = src => new Audio(src) }) -> { unlock(), playSe(name), playVoice(friend, cue), playBgm(name, { loop = true }), stopBgm(), setSettings(s), settings() }`
    - `muted` なら何も鳴らさない(BGM は止める)。音量は種類ごとの設定値
    - 声: 鳴っている声があり `voiceWins` が false なら新しい声を捨てる。true なら今の声を止めて鳴らす。声が終わったら(`ended`/`error`)「鳴っていない」に戻す
    - ファイルが無い・再生できない: `play()` の Promise 拒否と `error` イベントを握りつぶす(例外も未処理の拒否も出さない)
    - `unlock()`: 最初のタップで呼ぶ。無音の再生を1回試して iPhone の音の制限を外す(失敗は無視)

- [ ] **Step 1: 失敗するテストを書く**

```js
const mem = (init = {}) => { const m = { ...init }; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };
test('保存したものを読み戻せる', () => { const st = mem(); saveSettings(st, { ...DEFAULT_SETTINGS, bgm: 0.1, speed: 2 }); assert.equal(loadSettings(st).bgm, 0.1); assert.equal(loadSettings(st).speed, 2); });
test('壊れた JSON・getItem の例外・範囲外は既定値に戻る', () => {
  assert.deepEqual(loadSettings(mem({ 'cb-settings': '{' })), DEFAULT_SETTINGS);
  assert.deepEqual(loadSettings({ getItem() { throw new Error('denied'); } }), DEFAULT_SETTINGS);
  const s = loadSettings(mem({ 'cb-settings': JSON.stringify({ bgm: 5, speed: 3 }) }));
  assert.equal(s.bgm, 1); assert.equal(s.speed, 1); assert.equal(s.se, 0.6);
});
test('saveSettings は setItem の例外で落ちない', ...);
test('声の優先度: 必殺は被弾を上書き、被弾は必殺を上書きしない、同じ強さは上書き', () => {
  assert.equal(voiceWins('damage1', 'special'), true);
  assert.equal(voiceWins('special', 'damage1'), false);
  assert.equal(voiceWins('attack1', 'attack2'), true);
  assert.equal(voiceWins(null, 'select'), true);
});
test('ファイルが無くても例外も未処理の拒否も出ない', async () => {
  // makeAudio が play() で reject する偽物を返す。process.on('unhandledRejection') で拾ったら失敗
});
test('muted なら makeAudio を呼ばない', ...);
test('声の再生中に優先度の低い声は捨てられ、高い声は前の声を pause してから鳴る', ...);
```

- [ ] **Step 2: 実行して失敗を確認** — Run: `node --test tests/audio.test.js` / Expected: FAIL
- [ ] **Step 3: `src/ui/audio.js` を実装**(パスは `assets/sound/<name>.mp3`、`assets/voice/<friend>/<cue>.mp3`)
- [ ] **Step 4: 全テスト** — Run: `npm test` / Expected: 全 PASS
- [ ] **Step 5: コミット** — `画面: 音の設定と再生`

---

### Task 4: 選ぶ順番を自由にする(picker)

**Files:**
- Modify: `src/ui/picker.js`
- Test: `tests/picker.test.js`

**Interfaces:**
- Produces(既存の関数名と引数は変えない):
  - `isComplete(p)` = `order` の全員に `picks` がある(`index` ではなく picks で判定)
  - 確定(`chooseSkill` で対象不要・`chooseTarget`)後の `index` = 次に picks の無いキャラの位置(後ろへ探し、無ければ先頭から。全員済みなら `order.length`)
  - 新規 `export function focus(state, p, unitId) -> Picker` — `order` にいるキャラならその位置へ移り `pendingSkill = null`(そのキャラの既存の pick は残し、選び直したら上書き)。いなければ `p` をそのまま返す
  - 新規 `export function tapUnit(state, p, unitId) -> Picker` — 対象選択中(`pendingSkill !== null`)で `unitId` が `targetOptions` に入っていれば `chooseTarget`、そうでなく `unitId` が自分の側なら `focus`、それ以外は `p`
  - `back` は残す(既存テストのため)。画面からは使わなくなる

- [ ] **Step 1: 失敗するテストを書く**

```js
test('2人目→1人目の順でも選べ、全員そろうと完了', () => { /* focus(A1) → 技1確定 → index は A2(後ろ優先)… → A0 も選ぶ → isComplete true */ });
test('選び終えたキャラを focus して選び直すと上書きされる', ...);
test('時間切れ用の commandsOf に順不同で選んだ分が全部入る', ...);
test('味方対象の技を選んでいる最中の味方タップは対象選択になる', () => { /* p2-sr の 仮まもり(ally)を pending → tapUnit(A0) → picks に target A0 */ });
test('対象選択中でなければ味方タップは focus、相手タップは何もしない', ...);
```

- [ ] **Step 2: 実行して失敗を確認** — Run: `node --test tests/picker.test.js` / Expected: FAIL
- [ ] **Step 3: 実装**
- [ ] **Step 4: 全テスト** — Run: `npm test` / Expected: 既存の picker テストも含め全 PASS
- [ ] **Step 5: コミット** — `画面: 選ぶ順番を自由に`

---

### Task 5: キャラ絵(上半身・顔の切り抜き・反転)

**Files:**
- Modify: `src/ui/portrait.js`, `src/data/validate.js`
- Test: `tests/data.test.js`

**Interfaces:**
- Produces:
  - キャラデータの任意項目: `face: { x, y }`(顔の中心。画像の左上を 0、右下を 100 とした %。無ければ `{ x: 50, y: 22 }`)、`flip: boolean`(無ければ false。true で左右反転)
  - `validateData`: `face` があれば x・y が 0〜100 の数、`flip` があれば boolean。違えば `<id>: face が不正` / `<id>: flip が不正`
  - `export function portrait(unit, mode = 'bust') -> HTMLElement` — `mode`: `'bust'`(上半身全体を枠に収める)/`'face'`(顔を中心に拡大して切り抜く。`background-size` 250%、`background-position` を face の x/y に)。画像は `background-image` で表示し、読めなかったら(`new Image()` の error)今の色と文字の仮表示。`flip` は `transform: scaleX(-1)`(仮表示の文字は反転しない)
  - `export function faceOf(charId) -> {x, y}`、`export function flipOf(charId) -> boolean`(テスト用に純粋関数として出す)

- [ ] **Step 1: 失敗するテストを書く** — `validateData` に不正な face / flip を渡すとエラー文が出る、正しい値や省略ではエラーなし。`faceOf('p1-sr')` が既定値 `{x:50, y:22}`
- [ ] **Step 2: 実行して失敗を確認** — Run: `node --test tests/data.test.js` / Expected: FAIL
- [ ] **Step 3: 実装**(`portrait` の DOM 部分はテストしない。Task 6 で目視)
- [ ] **Step 4: 全テスト** — Run: `npm test` / Expected: 全 PASS
- [ ] **Step 5: コミット** — `画面: キャラ絵の切り抜きと反転`

---

### Task 6: バトル画面の作り直し

**Files:**
- Rewrite: `src/ui/battle-screen.js`
- Modify: `style.css`(バトル部分を置き換え)、`src/main.js`(audio と settings を渡す、BGM)

**Interfaces:**
- Consumes: Task 2 `buildTimeline` `badgesOf`、Task 3 `createAudio` `loadSettings` `saveSettings`、Task 4 `tapUnit` `focus` `isComplete`、Task 5 `portrait`
- Produces: `mountBattle(root, { state, mySide, onSubmit, onLeave, audio = null, settings, onSettings })` → 今と同じ `{ showTurn(result, done), currentCommands(), setRemaining(ms), destroy() }`。`audio` が null なら無音で動く。`onSettings(newSettings)` は ×1/×2・消音を変えたときに呼ばれ、main.js が保存して `audio.setSettings` する

**画面の要素**(spec §5.1 の配置。844×390 基準の割合で、`vw`/`vh` か container 単位で組む)
- 上: `TURN n`・残り時間・`×1`/`×2` 切り替え・`ログ`(履歴を重ねて表示、もう一度押すか外側タップで閉じる)・消音(🔇/🔊 ではなく文字「音 ON/OFF」でよい)
- 左上: 相手3人(`portrait(u,'face')` を縦長の枠で、HP の数字とバー、状態の印 `badgesOf`)
- 右半分: いま選んでいるキャラ(`portrait(u,'bust')`、名前とランク)。再生中は行動中のキャラに入れ替え、相手なら「相手」の印
- 右端: 技カード4枚(技名・消費 MP・必殺は「MAX」か残りゲージ)。使えない技は暗く押せない
- 右下: `選択完了`(`isComplete` のときだけ押せる。押すと `se-decide` と `onSubmit(commandsOf(picker))`、待ち状態へ)
- 下: 味方3人(顔・HP/MP の数字とバー・ゲージ・状態の印・「技名 → 対象名」か「未選択」)
- 中央: 1行ログ(beat の line で置き換え)
- 長押し(450ms)で詳細(名前・HP/MP・ゲージ・状態の印)。長押しの後の click は捨てる
- キャラのタップは `tapUnit`。選ぶ番のキャラが変わったら、そのキャラの `select` の声

**再生**
- `showTurn(result, done)`: `buildTimeline(result.events, shown, mySide, settings.speed)` の beat を順に: line を出して履歴に足す → patch を shown に当てて再描画 → fx を CSS クラス/要素で出す(lunge・shake・number・cutin・down・revive)→ voice/se を鳴らす → `ms` 待つ
- 再生中に画面のどこかをタップ → 残りの beat の line を履歴に足し、`shown = result.state` にして即終了(fx は消す、`setTimeout` はすべて解除)
- 終了後は今と同じ(勝敗表示 or 次のターンの選択。勝敗は `bgm-win` / `bgm-lose`)
- fx は transform と opacity だけで動かす(カクつき対策)

- [ ] **Step 1: 実装**(DOM と CSS。純粋なロジックは Task 2〜5 に済んでいるので、ここは新しい自動テストなし)
- [ ] **Step 2: 全テスト** — Run: `npm test` / Expected: 全 PASS
- [ ] **Step 3: Chrome で手動確認**(`python -m http.server` + 同一オリジンの iframe で 844×390 と 667×320)。台帳に結果を書く
  - [ ] どちらのサイズでもスクロールなし、技カード・選択完了・味方が押せる大きさ
  - [ ] 2人目→1人目の順に選べ、下に「技 → 対象」が出て、選択完了で再生が始まる
  - [ ] 1行ログが置き換わる。ログボタンで履歴が見える
  - [ ] 行動キャラの踏み込み、被弾の揺れ、ダメージ数字、HP バーの減り、倒れる演出が見える
  - [ ] 必殺技でカットインが出る。連携・友情技は色と文字が変わる
  - [ ] ×2 で速くなる。再生中のタップで最後まで飛び、表示が次のターンの状態と一致する(HP の数字を見比べる)
  - [ ] 相手の長押しで MP と状態が見え、そのあと誤って対象選択にならない
  - [ ] 時間切れ(`Date.now` を +61 秒)で、選んだ分はその技、残りは技1
  - [ ] 素材なしでコンソールに 404 以外のエラーが無い。仮の音ファイルで効果音が鳴り、消音で止まる(`python` の `wave` で短い音を作り、`assets/sound/se-hit.mp3` の名前で一時的に置く。Chrome は中身で形式を判断するので鳴る。鳴らなければ一時的にパスを .wav に変えて確認。確認後に削除し、コミットしない)
- [ ] **Step 4: コミット** — `画面: バトル画面を参考配置と演出で作り直し`

---

### Task 7: ホーム(音の設定・クレジット・ホーム画面に追加)

**Files:**
- Modify: `index.html`, `src/main.js`, `style.css`
- Create: `manifest.webmanifest`, `assets/icons/icon-192.png`, `assets/icons/icon-512.png`, `assets/icons/apple-touch-icon.png`(180px), `scripts/make-icons.py`, `assets/credits.txt`

**Interfaces:**
- Consumes: Task 3 の全部
- Produces:
  - ホームに `練習`・`設定`・`クレジット`。設定は BGM・効果音・声の音量(0〜100 のスライダー)と消音。変えたら即保存・反映
  - 最初のタップ(どのボタンでも)で `audio.unlock()`、ホームでは `bgm-home`、バトルでは `bgm-battle`
  - クレジット: `assets/credits.txt` を fetch してそのまま表示。読めなければ「なし」
  - ホーム画面に追加: `manifest.webmanifest`(`display: "fullscreen"`, `orientation: "landscape"`, `start_url: "./"`, `background_color`/`theme_color` は背景色)、`<link rel="manifest">`、`<meta name="apple-mobile-web-app-capable" content="yes">`、`<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`、`<link rel="apple-touch-icon">`
  - 案内: ブラウザで開いているとき(`matchMedia('(display-mode: fullscreen)')`・`(display-mode: standalone)`・`navigator.standalone` のどれも偽)だけ、ホームに「ホーム画面に追加すると全画面で遊べます」
  - アイコン: `scripts/make-icons.py` が標準ライブラリ(zlib)だけで、背景色の四角に簡単な図形の PNG を3サイズ書き出す(仮のアイコン)

- [ ] **Step 1: 実装**
- [ ] **Step 2: 全テスト** — Run: `npm test` / Expected: 全 PASS
- [ ] **Step 3: Chrome で手動確認**
  - [ ] 設定で音量・消音を変え、再読み込みしても残る(`localStorage` の `cb-settings`)
  - [ ] クレジットが表示される(`assets/credits.txt` の中身)
  - [ ] 開発者ツールの Application → Manifest にエラーが無く、アイコンが3つ読める
  - [ ] 案内がブラウザ表示のときだけ出る
- [ ] **Step 4: コミット** — `画面: 音の設定・クレジット・ホーム画面に追加`

実機(iPhone・Android)でのホーム画面追加の確認は、マージ後に Pages を更新してユーザーに頼む(受け入れ基準の最後の項目)。
