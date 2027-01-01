# フレンド対戦の深層解放 Implementation Plan

> 実装は Codex、差分の確認とコミットは Claude(ユーザーの運用)。

**Goal:** フレンドへの対戦の申し込みで深層解放あり/なしを選べ、「あり」なら深層込みで戦う。
**Spec:** `docs/superpowers/specs/2027-01-01-friend-deep-design.md`

## Global Constraints
- ランダムな相手・部屋の番号で入る対戦は深層なしのまま
- UI の文に説明の括弧書きを足さない(「(深層解放あり)」の表示は仕様なのでよい)
- 通信の版を 10 → 11

## Review Focus
- 古い版の端末との組み合わせ: 版が違えば今まで通り 'version' で弾かれる
- 「なし」の部屋に deep 付きのチームで入ろうとしたら弾く(今と同じ)
- 「あり」の部屋で、深層の理論値を超えたステータス・知らない deep の効果は弾く
- 申し込みの deep が無い(古いデータ)ときは「なし」
- 受けた側の知らせに「(深層解放あり)」が出る

### Task 1: ずる判定と通信
- `src/game/fighter-check.js`: `knownFighter(f, { deep = false } = {})`。deep なら `maxStatsWithDeep` まで許し、f.deep を検査して通す。テストを足す
- `src/net/protocol.js` PROTOCOL 11。host が部屋の設定(deep)を持ち、guest の hello に `deep` を載せ、食い違えば弾く。`src/net/host.js`・guest 側・テスト
### Task 2: 申し込みと画面
- `src/net/firebase.js` の `sendInvite({ ..., deep })`(true のときだけ項目を足す)、watchInvites で読む。`firestore.rules` の invites に `deep`(bool、任意)
- `src/ui/match.js` の onRealtime / onAccept: 選んだ設定で `fightersOf`(deep 込み)か `onlineFightersOf` を使う
- `src/ui/friends-screen.js`: 申し込みの小さな画面(なし/あり、前回の選択を端末に覚える)、受けた側の知らせに「(深層解放あり)」
### Task 3: 仕上げ
- ルールブックのオンライン対戦の説明、お知らせ(news.js)、版の印、npm test
