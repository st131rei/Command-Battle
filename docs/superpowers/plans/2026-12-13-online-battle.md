# オンライン対戦 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** スマホ2台で、片方が部屋を作り、もう片方が部屋コード(または招待リンク)で入ると、ホスト計算の3対3バトルが最後まで遊べる(WBS 6)。

**Architecture:** 通信の決めごと(メッセージの形・部屋コード・招待リンク)と、ホスト側・ゲスト側の進行は **PeerJS に触れない純粋なモジュール**にして自動テストする。PeerJS と TURN はアダプタ1つ(`peer.js`)に閉じ込め、2つのブラウザタブで手動確認する。バトル計算は今の `session.js`(ホストだけが持つ)をそのまま使い、ゲストはコマンドを送って結果を受け取るだけ。

**Tech Stack:** PeerJS 1.5.4(CDN、試作と同じ)、Metered TURN(資格情報 API)、素の ES modules、`node:test`。

**Spec:** `docs/superpowers/specs/2026-12-12-command-battle-design.md` §5.6・§5.11、`docs/superpowers/specs/2026-12-13-battle-presentation-design.md` §6(工程6への申し送り)。受け入れ基準は Vault の `03_Projects/Command-Battle.md`「接続」「バトル」節。

## Global Constraints
- サーバーを持たない。PeerJS の無料シグナリング + Metered TURN
- **TURN の鍵(アプリ名・API キー)はリポジトリに入れない**(公開リポジトリのため)。ホストが設定画面で1回入力して端末に保存し、招待リンクの `#`(サーバーに送られない部分)に載せてゲストに渡す。鍵が無いときは STUN だけで接続を試みる
- ホストが計算し、ゲストはコマンドのみ送る。ゲストの画面には結果(state と events)だけが届く。相手が選んだ内容は処理が始まるまでどちらの画面にも出ない
- ホスト = side A、ゲスト = side B。コマンドは必ず `mergeCommands`(`session.submit` の中で使用済み)を通す
- ゲストのコマンドには必ずターン番号を付け、`submit(..., turn)` で照合する
- 1分タイマーは**ホストが基準**。結果を送った後、ホストとゲストの両方が再生を終えた(または結果送信から 30 秒経った)時点でホストがタイマーを始め、残り時間をゲストに送る
- 時間切れ時、ゲストの選びかけは「下書き」としてホストに送られていたものを使う
- 切断: 6 秒何も届かなければ切断とみなし「切断されました」とホームに戻るボタンを出す
- 編成はまだ無い(工程8)。両者とも練習と同じ仮編成を使い、開始時に編成データ(`Fighter[]`)を交換する形だけ先に作る
- 画面の文言は日本語。コミットメッセージは日本語、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus
1. **古いターンのメッセージ**: 遅れて届いた前ターンの cmd/draft/ready は無視され、今のターンを壊さない(Task 2 にテスト)
2. **片方の再生が終わらない**(タブが裏に回ってタイマーが止まる等): 結果送信から 30 秒でタイマーが始まる(Task 2 にテスト)
3. **不正なメッセージ**(型違い・未知の t・JSON でない): 例外にならず無視される(Task 1 にテスト)
4. **ゲストが選んだ技は、時間切れでも下書きとして反映される**(Task 2 にテスト)
5. **決着後のメッセージ**: 決着後の cmd は無視され、両方に同じ勝敗が出る(Task 2 にテスト、Task 5 の手動確認)

---

### Task 1: 通信の決めごと(protocol)

**Files:**
- Create: `src/net/protocol.js`
- Test: `tests/protocol.test.js`

**Interfaces:**
- Produces:
  - `export const PROTOCOL = 1`
  - `export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'`、`export function makeRoomCode(rng = Math.random) -> string`(4文字)、`export function normalizeCode(s) -> string | null`(大文字化・空白除去、4文字で CODE_CHARS のみなら返す)
  - `export const peerIdOf = code => 'command-battle-' + code`
  - `export function inviteUrl(base, { room, app, key }) -> string` — `base#room=XXXX&app=..&key=..`(app/key が空なら入れない)
  - `export function parseInvite(hash) -> { room: string|null, app: string, key: string }`(`#` の有無どちらでも)
  - `export function validMessage(m) -> boolean` — 次の形だけ true(それ以外・null・配列は false):
    - `{ t:'hello', v:number, team: Fighter[3] }`(Fighter = `{ charId: string, stats: object }`)
    - `{ t:'start', state: object }` / `{ t:'result', turn:number, result: { state: object, events: array } }`
    - `{ t:'cmd'|'draft', turn:number, commands: object }` / `{ t:'ready', turn:number }` / `{ t:'timer', turn:number, ms:number }`
    - `{ t:'ping'|'pong', at:number }` / `{ t:'bye' }` / `{ t:'error', reason:string }`

- [ ] Step 1: テストを書く(コードの形と文字、normalizeCode の大小文字・空白・不正文字、inviteUrl→parseInvite の往復、app/key 無し、validMessage の正例すべてと負例: 未知の t・turn が文字列・team が2人・null・配列・文字列)
- [ ] Step 2: 実行して失敗を確認 — `node --test tests/protocol.test.js` / Expected: FAIL
- [ ] Step 3: 実装
- [ ] Step 4: `npm test` / Expected: 全 PASS
- [ ] Step 5: コミット `通信: メッセージの形と部屋コード`

---

### Task 2: ホストの進行(host)

**Files:**
- Create: `src/net/host.js`
- Test: `tests/host.test.js`

**Interfaces:**
- Consumes: `createSession / submit / tick / restartTimer / remainingMs / TURN_MS`(`src/battle/session.js`)、`createBattle`、`validMessage`
- Produces: 純粋なホスト進行。すべて `{ match, out: Message[], result: TurnResult|null }` を返す(`out` はゲストに送るメッセージ、`result` は自分の画面で再生するもの)
  - `export const READY_CAP_MS = 30000`
  - `export function createHost(hostTeam, now, rng) -> Match` — `{ phase:'lobby', hostTeam, session:null, ready:{A:false,B:false}, resultAt:0, draftB:null, rng }`
  - `export function onGuest(match, msg, now)`:
    - 不正(`!validMessage`)→ 変化なし
    - `hello`(lobby のときだけ。v が PROTOCOL と違えば `out:[{t:'error', reason:'version'}]`)→ `createBattle(hostTeam, msg.team)` でセッション開始、`phase:'battle'`、`out:[{t:'start', state}, {t:'timer', turn:1, ms:TURN_MS}]`
    - `cmd` → `submit(session,'B',commands,now,msg.turn)`。結果が出たら `afterResult`
    - `draft` → `msg.turn === session.turn` のときだけ `draftB = commands`
    - `ready` → `msg.turn === session.turn` のときだけ `ready.B = true`、両方そろえば `startTimer`
  - `export function onHostCommands(match, commands, now)` — `submit(session,'A',...)`、結果が出たら `afterResult`
  - `export function onHostReady(match, now)` — `ready.A = true`、両方そろえば `startTimer`
  - `export function onTick(match, now, hostDraft)`:
    - タイマー待ち中(`resultAt > 0`)で `now - resultAt >= READY_CAP_MS` → `startTimer`
    - それ以外は `tick(session, now, { A: hostDraft, B: draftB })`、結果が出たら `afterResult`
  - `afterResult`(内部): `out:[{t:'result', turn: 結果前のターン, result}]`、`session.deadline = Infinity`、`ready={A:false,B:false}`、`resultAt=now`、`draftB=null`。決着なら `phase:'over'`
  - `startTimer`(内部): `restartTimer`、`resultAt=0`、`out:[{t:'timer', turn, ms:TURN_MS}]`
  - `export const hostRemaining = (match, now) => remainingMs(match.session, now)`(タイマー待ち中は `TURN_MS` を返す)
  - `phase:'over'` では何を受けても変化なし

- [ ] Step 1: テストを書く:
  - hello で start と timer を送り、state は A=ホスト編成・B=ゲスト編成
  - バージョン違いの hello は error を返し lobby のまま。battle 中の hello は無視
  - 両者の cmd がそろうと result を送り、`result` も返る。ターン番号付きで、ゲストの command は B の unit にだけ効く(A の unit を指定しても無視)
  - 前のターン番号の cmd / draft / ready は無視
  - 結果の後はタイマー待ち(deadline Infinity、hostRemaining は TURN_MS)。ready が A・B そろうと timer を送る。片方だけなら送らない
  - 結果から 30 秒経てば ready がそろわなくても timer を送る
  - 時間切れ: ゲストの draft(技2)が使われ、ホストの hostDraft も使われる(イベントの skillIndex で確認)
  - 決着後の cmd は無視(out が空)
  - 不正メッセージ(`{t:'cmd', turn:'1'}` など)は無視
- [ ] Step 2: 失敗を確認 — `node --test tests/host.test.js`
- [ ] Step 3: 実装
- [ ] Step 4: `npm test` 全 PASS
- [ ] Step 5: コミット `通信: ホストの進行`

---

### Task 3: ゲストの進行(guest)

**Files:**
- Create: `src/net/guest.js`
- Test: `tests/guest.test.js`

**Interfaces:**
- Produces: `{ view, out, show }` を返す純粋関数(`show` は画面への指示)
  - `export function createGuest(team) -> View` — `{ phase:'joining', team, turn:0, deadlineAt:Infinity, lastDraft:'' }`
  - `export function guestHello(view) -> Message` — `{ t:'hello', v:PROTOCOL, team }`
  - `export function onHost(view, msg, now)`:
    - 不正 → 変化なし
    - `start` → `phase:'battle'`, `turn = state.turn`, `show:{ type:'start', state }`
    - `timer` → `msg.turn === view.turn` なら `deadlineAt = now + ms`
    - `result` → `turn = result.state.turn`、`deadlineAt = Infinity`、`show:{ type:'result', result }`。決着なら `phase:'over'`
    - `error` → `show:{ type:'error', reason }`
  - `export function guestCommands(view, commands) -> Message` — `{ t:'cmd', turn: view.turn, commands }`
  - `export function guestDraft(view, commands) -> { view, out: Message|null }` — 前回送った下書きと JSON が同じなら `null`
  - `export function guestReady(view) -> Message` — `{ t:'ready', turn: view.turn }`
  - `export const guestRemaining = (view, now) => view.deadlineAt === Infinity ? TURN_MS : Math.max(0, view.deadlineAt - now)`

- [ ] Step 1: テスト(start→battle、timer の turn 照合、result で turn が進み deadline が消える、決着で over、下書きは変化したときだけ送る、cmd/ready に turn が付く、不正メッセージ無視)
- [ ] Step 2: 失敗を確認
- [ ] Step 3: 実装
- [ ] Step 4: `npm test` 全 PASS
- [ ] Step 5: コミット `通信: ゲストの進行`

---

### Task 4: PeerJS のアダプタ(peer)

**Files:**
- Create: `src/net/peer.js`
- Modify: `index.html`(PeerJS 1.5.4 の CDN を `<script>` で読む。試作と同じ URL)

**Interfaces:**
- Produces:
  - `export async function iceConfig({ app, key }) -> RTCConfiguration` — app/key があれば `https://<app>.metered.live/api/v1/turn/credentials?apiKey=<key>` を取得、失敗・未設定なら `{ iceServers:[{urls:'stun:stun.l.google.com:19302'}] }`
  - `export function hostRoom({ ice, onCode, onOpen, onData, onClose }) -> { send(msg), close() }` — 部屋コードを作って `new Peer(peerIdOf(code), { config: ice })`。`unavailable-id` なら別のコードで最大5回作り直す。最初の1接続だけ受け入れる(2人目は close)
  - `export function joinRoom(code, { ice, onOpen, onData, onClose }) -> { send(msg), close() }`
  - 両方とも: open 後は1秒ごとに `ping`、`ping` には `pong` を返す。6秒何も届かなければ `onClose('timeout')`。`conn.close`/`error`/`peer.error`(接続前の `peer-unavailable` 含む)は `onClose(理由)`。`onClose` は1回だけ。`close()` は `bye` を送ってから閉じる。受信は `validMessage` を通ったものだけ `onData` へ(ping/pong/bye は内部で処理)
- 自動テストなし(Task 5 の手動確認で見る)

- [ ] Step 1: 実装
- [ ] Step 2: `npm test` 全 PASS(既存テストが壊れていないこと)
- [ ] Step 3: コミット `通信: PeerJS と TURN のアダプタ`

---

### Task 5: 対戦の画面とつなぎ込み

**Files:**
- Modify: `index.html`、`src/main.js`、`style.css`
- Create: `src/ui/lobby.js`(部屋作成・参加画面の DOM)

**Interfaces:**
- Consumes: Task 1〜4、`mountBattle`(`showTurn` / `currentCommands` / `setRemaining`)
- Produces:
  - ホームに「部屋を作る」「部屋に入る」。設定画面に「通信(TURN)」のアプリ名・API キー入力(端末に保存、キー `cb-turn`)
  - **部屋を作る**: 部屋コードを大きく表示、「招待リンクをコピー」(`inviteUrl`。コピーできなければ表示して選択)、状態(待機中/接続しました)、「やめる」
  - **部屋に入る**: 4文字の入力と「入る」。招待リンクで開かれたら(`#room=`)コード入力済みで参加画面を出し、app/key は端末に保存
  - 接続後: ゲストは `hello` を送り、ホストは `onGuest` → `start` で両者 `mountBattle`(ホスト mySide A、ゲスト mySide B)
  - ホスト: `onSubmit` → `onHostCommands`、250ms ごとに `onTick(match, now, screen.currentCommands())`、`result` は `screen.showTurn(result, () => onHostReady)`、`setRemaining(hostRemaining)`、`out` は全部 `send`
  - ゲスト: `onSubmit` → `send(guestCommands)`、1秒ごとに `guestDraft(view, screen.currentCommands())` を送る、`result` は `showTurn(result, () => send(guestReady(view)))`、`setRemaining(guestRemaining)`
  - 切断(`onClose`)→ バトル中でもロビーでも「切断されました」と「ホームに戻る」を重ねて出す。決着後の切断は表示しない
  - 決着後「ホームに戻る」で `close()`

- [ ] Step 1: 実装
- [ ] Step 2: `npm test` 全 PASS
- [ ] Step 3: 手動確認(`python -m http.server`、Chrome の2つのタブ、TURN 未設定の STUN のみで可)。台帳に結果を書く
  - [ ] タブ1で部屋を作る → コード表示。タブ2でコードを入れて入る → 両方バトル画面(タブ1は仮A/仮B/仮C が味方、タブ2は相手側の編成が味方)
  - [ ] 両方で選んで選択完了 → 両方で同じ行が再生され、終了後の HP の数字が両画面で一致(自分側/相手側を入れ替えて見比べる)
  - [ ] 片方だけ選んで待つ → 両方の残り時間がほぼ同じ(±2秒)で進み、時間切れで進む。ゲストが1人だけ選んでいた技がその通りに使われる
  - [ ] 招待リンク(`#room=…`)を新しいタブで開くとコード入力済みで参加できる
  - [ ] 片方のタブを閉じる → もう片方に6秒以内に「切断されました」、ホームに戻れる
  - [ ] 決着まで遊ぶ → 両方に同じ勝敗(自分視点で勝利/敗北が逆)
  - [ ] 存在しないコードで入る → 「部屋が見つかりません」等が出てホームに戻れる
- [ ] Step 4: コミット `画面: オンライン対戦(部屋作成・参加・切断)`

実機2台(携帯回線どうし)での確認は、Pages 反映後にユーザーに頼む(受け入れ基準「接続」)。
