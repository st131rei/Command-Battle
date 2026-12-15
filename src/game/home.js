import { CHARACTERS } from '../data/characters.js';
import { ownedIds } from './save.js';

// ホームに立つキャラのセリフ(2026-12-15)。docs/voice/home-lines.md の表と同じ文字にする(テストで確かめる)
// 声は assets/voice/<friend>/home1〜5.mp3。無ければ文字だけ
export const HOME_LINES = {
  nakata: [
    '今日も一杯いっとく？',
    '守りは任せとけ。後ろは振り返らなくていい',
    'エスプレッソ飲んだし、今日は誰より速いぞ',
    '疲れたらコーヒーブレイクな。無理は禁物',
    'よし、そろそろ行くか。準備できてる？',
  ],
  ogata: [
    '腹減った…なんか食ってからにしない？',
    '前は俺が立つ。全部受け止めてやる',
    '今度、馬見に行こうぜ。かっこいいんだよ',
    '食べ放題って聞くと、本気出ちゃうんだよな',
    '勝ったら焼肉な。約束だぞ',
  ],
  yamaguchi: [
    'その編成、計算上は勝てるよ',
    'この本？ もう三回読んだ',
    '相手の弱点なら、もう分析済み',
    '焦らなくていい。答えは最初から決まってる',
    '予習はばっちり。あとは実行するだけ',
  ],
  usukura: [
    '電車の時間までなら付き合う',
    '作用があれば反作用がある。物理の基本だよ',
    'この路線、実は日本で一番古い区間があってね…',
    '実験してみないと、わからないこともある',
    '次の快速、乗り遅れないでね',
  ],
  kinpara: [
    '拳でも銃でも、好きなほうで相手してやる',
    '今日の調子？ 最高に決まってるだろ',
    '構えてる時間があったら、先に撃つ',
    '鍛えた分だけ強くなる。それだけだ',
    'さっさと始めようぜ。体がうずいてる',
  ],
  naoto: [
    'ピクルス、食べる？ 自家製だよ',
    '上から見てると、全部よく見えるんだよね',
    'じわじわ効いてくるのが、いいんだよ',
    '酸っぱいのは苦手？ そのうち慣れるって',
    '長い腕は便利だよ。高いところも届くし',
  ],
  sugai: [
    'パス回してくれれば、決めてやるよ',
    '試合前のアップは大事。ちゃんと体あっためとけ',
    '声出していこうぜ！ 声！',
    'ハットトリック、今日も狙っていく',
    '走り負けたら終わりだからな',
  ],
  kazuma: [
    '体調は大丈夫？ 顔色、診てあげようか',
    'ケガしたら言って。すぐ治すから',
    '人間の骨は206本。今日はそういう気分なんだ',
    '健康第一。勝つのはその次',
    '実は僕、昨日の夢でもう勝ってたんだよね',
  ],
  matsumura: [
    'まずはブドウジュースで乾杯だ',
    '力だけじゃない。流れを読むのが拳法だ',
    '攻めも守りも、バランスが大事なんだよ',
    '鍛錬は毎日。今日も一本いっとくか',
    'ポリフェノールは体にいいんだぞ',
  ],
};

const shownIds = () => Object.keys(CHARACTERS).filter(id => !CHARACTERS[id].hidden);
const pick = (list, rand) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];

// ホームに出すキャラ: プロフィールのアイコン → 無ければ手持ちからランダム → 手持ちも無ければ全キャラから
export function homeCharId(save, rand = Math.random) {
  const icon = save.profile?.icon;
  if (icon && Object.hasOwn(CHARACTERS, icon) && !CHARACTERS[icon].hidden) return icon;
  const owned = ownedIds(save).filter(id => !CHARACTERS[id].hidden);
  return pick(owned.length ? owned : shownIds(), rand);
}

// 次のセリフの番号(前と同じにしない)
export function pickLine(count, prev, rand = Math.random) {
  if (count < 2) return 0;
  const rest = [...Array(count).keys()].filter(i => i !== prev);
  return pick(rest, rand);
}

export const homeVoiceCue = index => `home${index + 1}`;
