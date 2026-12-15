# UI 大改善 段階① 手順書(共通部品・ホーム・バトルの入口・CPU戦・星片)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ネオン・アーケード(案B)の共通部品を作り、ホーム・下のタブ(ホーム/ガチャ/キャラ/編成/バトル)・バトルの入口・CPU戦の準備を作り直し、「石」を「星片」に改める。

**Architecture:** 新しい見た目は別ファイル `ui.css`(接頭辞 `n-` のクラスと、`#battle` 以外の画面だけに効く指定)に置き、`style.css` の全体の指定(`button` など)は触らない。ホームのキャラ選びとセリフ選びは純粋関数(`src/game/home.js`)にしてテストする。画面の組み立ては今と同じく `index.html` + `src/main.js`、共通のポップアップは `src/ui/modal.js`。

**Tech Stack:** 素の JS(ES モジュール)・CSS・node:test。画像の加工は PowerShell の System.Drawing(追加のインストールなし)。

**Spec:** `docs/superpowers/specs/2026-12-15-ui-redesign-design.md`(段階①=「進める順番」の 1)。見た目の手本: `.superpowers/brainstorm/18538-1797335264/content/visual-style.html` の B と `layout.html`。

## Global Constraints

- バトル画面(`#battle`・`battle-screen.js`・`timeline.js`・`log.js`・`picker.js`)は変えない。新しい CSS はバトル画面に効かないこと。
- ゲームの中身(確率・育成・セーブの形・通信・ルール)は変えない。セーブの項目名 `stones` はそのまま。
- 横向き専用、基準 844×390。ノッチの安全領域(`env(safe-area-inset-*)`)を守る。外部フォントを読み込まない。
- 色: 地 #0b1030 → #1a0c3a → #071a2e のグラデーション+うすい走査線/水色 #3ff0ff(選択中・枠・数字)/ピンク #ff4fd8(題名・強調・NEW)/紫 #7a5cff。角を斜めに切った枠(clip-path)、平行四辺形のボタン、主ボタンはピンク→紫→水色のグラデーション。
- 参考画像のゲームの飾り・題字・配色はまねしない。
- 画面に出る通貨の「石」はすべて「星片」。「覚醒石」は別物でそのまま(今「石」とだけ書いてある覚醒石の所は「覚醒石」に直す)。
- 新しい機能は足さない。
- コミットメッセージは日本語、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。

## Review Focus

1. **バトル画面に新しい見た目が漏れる**: 新しい CSS が `button`・`body` など全体の指定を変えると、バトルの見た目が変わる → Task 3 の確認手順でバトル画面のスクリーンショットを前後で比べる。
2. **小さい画面ではみ出す**: iPhone SE 横(667×375)でホームの吹き出し・ボタンが重なる・切れる → Task 4・5 の確認手順で 667×375 と 844×390 の両方を見る。
3. **招待リンクで開いたとき**: 「部屋を作る/入る」ボタンがホームから消えても、招待リンク(`#room=…`)から参加画面に入れる。編成なしのときはホームに警告が出る → Task 5 の確認手順。
4. **プロフィールのアイコンが持っていない・隠しキャラ**: ホームのキャラ選びが空や隠しキャラにならない → Task 2 のテスト。
5. **声のファイルがまだ無い**: `home1.mp3` が無くてもエラーを出さず文字だけ出る → Task 4 の確認手順(コンソールにエラーが無い)。

---

### Task 1: 「石」→「星片」と星片のアイコン

**Files:**
- Create: `scripts/make-star-shard.ps1`, `assets/ui/star-shard-64.png`, `assets/ui/star-shard-128.png`, `assets/ui/star-shard-card.jpg`
- Modify: `src/game/outcome.js:51`, `src/game/profile.js:58`, `src/main.js`(103・117・118・145・424・488 行目)、`src/ui/gacha-screen.js:46`, `src/ui/profile-screen.js:43`, `src/ui/roster-screen.js:148,154`, `src/ui/rulebook.js`(90・96・99・101・103〜105・109・122 行目)、`index.html:112,120,121`, `src/game/news.js`
- Test: `tests/outcome.test.js`, `tests/profile.test.js`, `tests/rulebook.test.js`, `tests/news.test.js`

**Interfaces:**
- Produces: `assets/ui/star-shard-64.png`・`star-shard-128.png`(透過、結晶だけを切り出した正方形)、`assets/ui/star-shard-card.jpg`(背景つき、横 768px)。後の Task は CSS で `url(assets/ui/star-shard-64.png)` を使う。

- [ ] **Step 1: テストを直す・足す**
  - `tests/outcome.test.js`: `` assert.equal(outcomeText(r), `星片 +${n}`) ``
  - `tests/profile.test.js`: `assert.match(rankText(r), /ランク 2 に上がった！ 星片 \+100/)`
  - `tests/rulebook.test.js` に追加: `rulebook()` の全文で、「覚醒石」を除いて「石」が残っていないこと。
    ```js
    test('ルールブック: 通貨は「星片」。「石」だけの書き方が残っていない', () => {
      const all = rulebook().flatMap(c => c.blocks.flatMap(b => [b.h, ...b.p])).join('\n');
      assert.match(all, /星片/);
      assert.doesNotMatch(all.replaceAll('覚醒石', ''), /石/);
    });
    ```
  - `tests/news.test.js` に追加: `NEWS[0].id === '2026-12-15-ui'` で、本文のどこかに「星片」がある。
- [ ] **Step 2: `npm test` で上の4つが失敗するのを確かめる**
- [ ] **Step 3: 文字を直す**
  - 通貨の「石」→「星片」: outcome・rankText・プロフィールの次のランク・CPU戦の説明(`勝ったときの星片 ×…`・`編成なしでは星片は増えません`・`勝っても負けても星片とレベルは変わりません`)・裏モード(`勝てば星片さらに ×…`)・データの要約(`星片 ${s.stones}`)・持ち物(`item('stone', '星片', …, 'ガチャを引く(1回 10)')`)・ガチャの説明と `index.html` のガチャの財布・ボタン(`星片 10`・`星片 100`)・ルールブック(見出し「石のもらい方」→「星片のもらい方」も)。
  - 覚醒石の所: `roster-screen.js:148` → `覚醒する(覚醒石 ${cost}個)`、`:154` → `聖晶 ${SHARD_PRICE[c.rank]} で覚醒石と交換`、`rulebook.js:90` → `必要な覚醒石は…`。
  - `src/game/news.js` の先頭に足す: `{ id: '2026-12-15-ui', date: '2026-12-15', title: '画面の見た目を新しくしました(第1弾)', body: ['ホーム・バトルの入口・CPU戦の画面を新しくしました。下のタブは「ホーム・ガチャ・キャラ・編成・バトル」になり、CPU戦・オンライン対戦・フレンドは「バトル」から選びます。', 'ガチャの「石」の名前が「星片」になりました(数はそのままです)。', 'ホームにキャラが立つようになりました。タップすると話します。', 'ほかの画面も順に新しくしていきます。'] }`
- [ ] **Step 4: アイコンを作る `scripts/make-star-shard.ps1`**
  - 引数: `-Src`(元フォルダ、既定 `C:\Users\なかたりく\Pictures\Screenshots\new img\素材`)。System.Drawing で読み込む。
  - 透過素材: 不透明度(アルファ)が 24 を超える画素の外接矩形を求め、それを含む正方形(余白 4%)に切り出し、64・128px に高品質で縮めて PNG で保存。
  - 背景つき: 横 768px に縮めて JPEG(品質 85)で保存。
  - 実行: `powershell -ExecutionPolicy Bypass -File scripts/make-star-shard.ps1`。出力の大きさが 64 は 20KB 以下・card は 150KB 以下であることを `ls -la assets/ui` で確かめる。
- [ ] **Step 5: `npm test` が全部通る。`grep -rn "石" src index.html | grep -v "覚醒石\|//"` で、通貨の「石」が残っていない(コメントは除く)**
- [ ] **Step 6: コミット** `星片: ガチャの石の名前を変更・アイコン素材`

---

### Task 2: ホームのキャラ選びとセリフ(純粋関数)

**Files:**
- Create: `src/game/home.js`
- Test: `tests/home.test.js`

**Interfaces:**
- Consumes: `ownedIds(save)`(`src/game/save.js`)、`CHARACTERS`。
- Produces:
  - `HOME_LINES: { [friend: string]: string[] }` — 9人×5行。`docs/voice/home-lines.md` の表と同じ文字。
  - `homeCharId(save, rand = Math.random) -> string` — `save.profile.icon` が隠しでない実在のキャラならそれ。無ければ手持ち(`ownedIds`、隠しを除く)からランダム、手持ちも無ければ隠しでない全キャラからランダム。
  - `pickLine(count: number, prev: number, rand = Math.random) -> number` — 0〜count-1。count が 2 以上なら prev と違う番号。
  - `homeVoiceCue(index: number) -> string` — `` `home${index + 1}` ``。

- [ ] **Step 1: テストを書く `tests/home.test.js`**
  - `HOME_LINES` の持ち主が、隠しでないキャラの friend の集合と一致し、どれも 5 行・空文字なし。
  - `docs/voice/home-lines.md` を読み、`| homeN.mp3 | セリフ |` の行を見出し `(フォルダ: xxx)` ごとに集めたものが `HOME_LINES` と完全に一致する(一覧とゲームの文字がずれない)。
  - `homeCharId`: icon が `'nakata-ssr'` なら `'nakata-ssr'`/icon が隠しキャラ `'p1-sr'` や未知の id なら手持ちから(手持ち `{ 'ogata-sr' }` だけなら `'ogata-sr'`)/手持ちが空なら隠しでないキャラのどれか(`rand = () => 0` で `Object.keys(CHARACTERS).filter(非隠し)[0]`)。
  - `pickLine(5, 2, () => 0.5)` が 2 以外/`pickLine(5, -1, () => 0)` が 0/`pickLine(1, 0, Math.random)` が 0/1000 回まわして範囲外が出ない。
  - `homeVoiceCue(0) === 'home1'`。
- [ ] **Step 2: `npm test` で失敗を確かめる(モジュールが無い)**
- [ ] **Step 3: `src/game/home.js` を書く**(`pickLine` は prev を除いた番号から選ぶ)
- [ ] **Step 4: `npm test` が通る**
- [ ] **Step 5: コミット** `ホームのキャラとセリフの選び方`

---

### Task 3: 共通部品(ui.css・アイコン・上の帯・下のタブ・ポップアップ)

**Files:**
- Create: `ui.css`, `src/ui/icons.js`, `src/ui/modal.js`
- Modify: `index.html`(`<link rel="stylesheet" href="ui.css">` を style.css の後に、`#topbar` と新しい `#tabbar`)、`src/main.js`(`show()` と `TABS`)、`style.css:330-336`(古いタブバー・≡ の指定を消す)
- Test: `tests/icons.test.js`

**Interfaces:**
- Produces:
  - `ICONS: { [name]: string }`(SVG の path の d 属性。名前: `home`・`gacha`・`chara`・`team`・`battle`・`news`・`friends`・`menu`・`close`)と `icon(name) -> SVGElement`(24×24 の viewBox、`currentColor` で描く)。
  - `openModal({ title: string, body: Node | Node[], actions: { label: string, primary?: boolean, onClick?: () => (void | false) }[], onClose?: () => void }) -> { close(): void }` — 画面全体を暗くし、上に題名の帯・右上に × ・中身・下に横並びのボタン。ボタンを押すと onClick、戻り値が `false` でなければ閉じる。× と背景を押すと閉じて onClose。Esc でも閉じる。
  - `ui.css` のクラス: `.n-frame`(斜め切りの枠)・`.n-btn` / `.n-btn.primary`(平行四辺形のボタン)・`.n-title`(ピンクの題名の帯)・`.n-tag`(色付きの札)・`.n-badge`(赤丸の数)・`.n-coin`(星片・飴の数の札。`.n-coin.star` は星片のアイコン付き)・`.n-modal`(ポップアップ)。
  - `#topbar`: 左に `#topbar-title`、右に `#topbar-stars`(星片)・`#topbar-candy`(飴)・`#menu-btn`。`show(id)` が画面ごとの題名(`TITLES = { home: '', gacha: 'ガチャ', roster: 'キャラ', teams: '編成', arena: 'バトル', practice: 'CPU戦' }`)と数を描く。ホームでは題名を出さず、≡ も隠す(ホームは右の縦の列にメニューがある)。
  - `TABS = ['home', 'gacha', 'roster', 'teams', 'arena']`。下のタブを出す画面 = TABS と `practice`。`practice` ではタブの `arena` を光らせる(`TAB_OF = { practice: 'arena' }`)。

- [ ] **Step 1: テスト `tests/icons.test.js`**: `ICONS` に上の9つの名前があり、どれも空でない文字列。(`icon()` は DOM を使うのでテストしない)
- [ ] **Step 2: 失敗を確かめる → `src/ui/icons.js` を書く → 通る**
- [ ] **Step 3: `ui.css` を書く**
  - 地の色・走査線は `#app.tabbed` と `.screen:not(#battle)` にだけ付ける。`body`・`button` など全体の指定は変えない。新しい部品はすべて `n-` で始まるクラス。
  - 上の帯の高さ `--top-h: 44px`、下のタブ `--tab-h` は今の値を使う。タブはアイコン+文字、選択中は水色の文字と下線の光。
- [ ] **Step 4: `index.html` と `main.js` を直す**: 新しいタブ(`data-tab="arena"`・アイコンは `icon()` で JS から差し込む)、`#topbar`、`show()` で `TAB_OF`・`TITLES`・数の更新。`window.addEventListener('storage', …)` の描き直しは TABS と `practice` の開いている画面を対象にする。この時点では `#arena` はまだ無いので Task 5 で作る(タブを押すとバトルの入口へ行けるのは Task 5 から)。
- [ ] **Step 5: 確かめる(ブラウザ、ローカルの `python -m http.server 8765`)**
  - 844×390 で各タブが切り替わる・上の帯に正しい数が出る・コンソールにエラーなし。
  - CPU戦を1回始め、バトル画面のスクリーンショットを、この Task の前(`git stash` で戻した状態)と比べて見た目が変わっていない。
- [ ] **Step 6: `npm test` が通る → コミット** `UI: 共通部品・上の帯・新しいタブ`

---

### Task 4: ホーム

**Files:**
- Modify: `index.html`(`#home` を作り直す)、`src/main.js`(ホームの描画)、`ui.css`
- Uses: Task 2 の `homeCharId`・`HOME_LINES`・`pickLine`・`homeVoiceCue`、`portrait(unit, 'bust')`、`profileBadge`、`audio.playVoice(friend, cue)`

**Interfaces:**
- Produces: `#home` の中身の id — `#home-profile`(左上、今のまま `profileBadge`)・`#home-stage`(キャラの絵)・`#home-bubble`(`<b>名前</b><p>セリフ</p>`)・`#btn-home-battle`(大きな「バトル」、下に小さく「CPU戦・オンライン・フレンド」)・`#btn-home-gacha`・`#btn-home-teams`・右の縦の列 `#btn-news`(`#news-badge` 付き、今の id のまま)・`#btn-friends`(今の id のまま)・`#btn-home-menu`・下に `#home-team`(使う編成/警告、今の id のまま)・`#install-hint`(今のまま)。`btn-host`・`btn-join` はホームから無くなる(Task 5 へ移す)。

- [ ] **Step 1: 組み立てる**
  - ホームを開くたびに `homeCharId(save)` でキャラを決め(プロフィールのアイコンが無ければ毎回ランダム)、絵は `portrait(..., 'bust')` を左〜中央に大きく、端を `mask-image` でぼかす。吹き出しに名前と `HOME_LINES[friend][i]`(最初は `pickLine(5, -1)`)。
  - 絵を押すと `pickLine(5, 前の番号)` で次のセリフにし、`audio.playVoice(friend, homeVoiceCue(i))`。ファイルが無いときは音が鳴らないだけ(audio は失敗を握りつぶす)。
  - `#btn-home-battle` → `openTab('arena')`、`#btn-home-gacha` → `openTab('gacha')`、`#btn-home-teams` → `openTab('teams')`、`#btn-home-menu` → `show('menu')`。
- [ ] **Step 2: 確かめる**: 844×390 と 667×375 で重なり・はみ出しなし/絵を押すとセリフが変わる/`assets/voice/*/home1.mp3` が無い状態でコンソールにエラーなし(404 のネットワークの記録は出てよい)/お知らせの未読の数が出る/プロフィールのアイコンを変えるとホームのキャラも変わる。
- [ ] **Step 3: `npm test` → コミット** `UI: 新しいホーム(キャラとセリフ)`

---

### Task 5: バトルの入口(arena)と CPU戦の準備

**Files:**
- Modify: `index.html`(`<section id="arena">` を足す、`#practice` を作り直す)、`src/main.js`、`ui.css`
- Uses: `openModal`(Task 3)、`online('host')` / `online('join')`(main.js の今の関数)、`openFriendsTab()`(main.js の今の関数)

**Interfaces:**
- Produces: `#arena` にカード3枚 `#arena-cpu`・`#arena-online`・`#arena-friends`(それぞれ札「ひとりで」「ふたりで」「フレンドと」、題名、1行の説明、キャラの絵の背景)。`#practice` の今の id(`practice-team`・`cpu-lv`・`cpu-minus`・`cpu-plus`・`cpu-desc`・`cpu-note`・`hard-*`・`btn-practice`)は残し、並びだけ変える。もどるボタン `#practice-back` → `show('arena')`。

- [ ] **Step 1: arena を作る**
  - カードの絵は、手持ちの SSR から(無ければ全キャラから)重ならないように3人を `portrait(..., 'bust')` で。arena を開くたびに選び直さない(起動中は同じ3人)。
  - `#arena-cpu` → `show('practice')`。`#arena-friends` → `openFriendsTab()`。
  - `#arena-online` → `openModal({ title: 'オンライン対戦', body: 説明1行, actions: [{ label: '部屋を作る', primary: true, onClick: () => online('host') }, { label: 'コードで入る', primary: true, onClick: () => online('join') }, { label: 'キャンセル' }] })`。
  - 戻り先: ふつうのオンライン対戦は `online(mode, code, { back: 'arena' })`(`startOnline` の `back` の既定 `'home'` を使わない。フレンド対戦は今どおり `openFriendsTab`)。フレンド画面の「もどる」(`friends-screen.js:285`)は `show('arena')`。`online()`・`busyElsewhere()` の警告は今どおりホームに出す。
- [ ] **Step 2: CPU戦の準備を作り直す**(`layout.html` の ②): 左に「使う編成」の3人(顔+名前+レア度)と合計戦闘力、右に CPU の Lv(大きい数字と −/+)・強さの言葉・説明・裏モードの欄・大きな「戦う」(`btn-practice`、裏モードなら「裏モードで戦う」)。CPU戦の後の戻り先は `practice`(今どおり)。
- [ ] **Step 3: 確かめる**: タブ「バトル」→ 3枚 → それぞれ開く/オンライン → 部屋を作る → ロビー → やめる で `arena` に戻る/招待リンク `http://127.0.0.1:8765/#room=ABCDE` で参加画面に入る(編成ありのとき)・編成なしならホームに警告/裏モードが解放済みのセーブで欄が収まる(844×390 と 667×375)/CPU戦を最後まで遊んで結果から `practice` に戻る。
- [ ] **Step 4: `npm test` → コミット** `UI: バトルの入口と CPU戦の準備`

---

### Task 6: 段階①のしめ

- [ ] **Step 1: 旧スタイルの消し忘れを確認**: `style.css` の `#home`・`.home-row`(ロビー・データでまだ使う所は残す)・`.friends-btn`・`.news-btn`・`.practice-team`・`.cpu-level` のうち、使われなくなった指定を消す。`grep` で HTML/JS に残っていないクラスだけ消す。
- [ ] **Step 2: 全体を見る**: ホーム → 各タブ → メニュー → お知らせ(新しいお知らせが未読で出る)→ フレンド → CPU戦(1戦)→ ガチャ(1回、財布が「星片」)。844×390・667×375、コンソールにエラーなし。
- [ ] **Step 3: `npm test` が全部通る**
- [ ] **Step 4: コード レビュー(superpowers:requesting-code-review)で全体を見てもらい、指摘を直す**
- [ ] **Step 5: ユーザーに実機の確認と push の可否を聞く**(push は返事をもらってから)
