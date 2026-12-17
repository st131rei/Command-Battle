# イベント「ウィンターカップ」の声(限定キャラ2人・強敵)

2026-12-17。限定キャラは恒常とは別の声(セリフ)にする(ユーザー指示)。強敵にも声(うなり)を付ける。
**2026-12-17: 下の台本で ElevenLabs で作って入れた(限定2人は本人の声、強敵は効果音のうなり)。**
セリフは下書き。書き換えてかまわない(書き換えたら Claude に伝える。ゲームの中の文字には出ないので、声を差し替えるだけでよい)。

## 置き場所と保存名
- 限定すがい SSR〈冬の選手権〉: `assets/voice/sugai-w1/<保存名>.mp3`
- 限定きんぱら SR〈応援団長〉: `assets/voice/kinpara-w1/<保存名>.mp3`
- 強敵ゴーレムキーパー: `assets/voice/boss-w1/<保存名>.mp3`
- 無いファイルは鳴らないだけ(ゲームは止まらない)

| 保存名 | いつ鳴るか |
|---|---|
| select | コマンドを選ぶ番が来たとき(強敵は CPU なので不要) |
| attack1 / attack2 | 技を使うとき(交互) |
| special | 必殺技のカットイン |
| damage1 / damage2 | 攻撃を受けたとき |
| heal | 回復・強化を受けたとき |
| faint | 倒れたとき |
| victory | 勝ったとき |

## 限定すがい SSR〈冬の選手権〉(sugai-w1)
声: 恒常すがいと同じ声(ElevenLabs の「すがい」)。キャプテンらしく、少し落ち着いて頼もしく。

| 保存名 | セリフ |
|---|---|
| select | 寒さなんて関係ねえ。行くぞ! |
| attack1 | 雪ごと蹴り抜く! |
| attack2 | ロングで狙う! |
| special | 冬の決勝、最後の一本! ゴールデンゴールだ! |
| damage1 | 足元、すべったか…! |
| damage2 | まだ時間は残ってる! |
| heal | サンキュー、温まったぜ! |
| faint | ここで…ホイッスルか…。 |
| victory | 優勝だ! みんな、胴上げしてくれ! |

## 限定きんぱら SR〈応援団長〉(kinpara-w1)
声: 恒常きんぱらと同じ声(ElevenLabs の「きんぱら」)。応援団らしく、腹から大声で。

| 保存名 | セリフ |
|---|---|
| select | 押忍! 応援、始めるぞ! |
| attack1 | 押忍ッ! |
| attack2 | 声で負けるな! |
| special | フレー! フレー! 全員、腹から声出せぇ! |
| damage1 | 応援団は、倒れねえ! |
| damage2 | ぐっ…声が…まだ出る! |
| heal | 押忍! 感謝する! |
| faint | 最後まで…エールを…。 |
| victory | 勝利の三三七拍子だ! |

## 強敵ゴーレムキーパー〈鉄壁の守護神〉(boss-w1)
言葉はしゃべらない。石の巨人のうなり声・咆哮だけ。
作り方: ElevenLabs の **Sound Effects**(文章から効果音を作る機能)に、下の英語の説明を1つずつ貼って作る。長さは 1〜3 秒。

| 保存名 | 中身 | Sound Effects に貼る説明 |
|---|---|---|
| attack1 | 短い気合いのうなり | `Deep guttural grunt of a giant stone golem, short, rocky rumble, 1 second` |
| attack2 | 低い唸り声 | `Low menacing growl of a huge rock monster, gravelly, 1.5 seconds` |
| special | 大きな咆哮 | `Massive roar of a colossal stone golem, earth shaking, echoing, rocks cracking, 3 seconds` |
| damage1 | 石が欠ける音とうめき | `Stone golem groaning in pain, rock cracking and crumbling, 1 second` |
| damage2 | 重いうめき | `Heavy painful rumble of a giant rock creature, deep and slow, 1.5 seconds` |
| heal | 力をためる低い響き | `Stone golem powering up, low resonant hum, rocks grinding back together, 2 seconds` |
| faint | 崩れ落ちる | `Giant stone golem collapsing, long dying groan, boulders crumbling and falling, 3 seconds` |
| victory | 勝ち誇る咆哮 | `Triumphant deep roar of a stone golem, slow and booming, 2.5 seconds` |
