// ランキングから見たプロフィールの、フレンドのボタン(2026-12-25)
// friends: 自分の一覧 [{ uid, mutual }](mutual = 相手も承認済み)。requests: 自分あての申請 [{ uid }]
// myProfile: サーバーの自分のプロフィール(無ければ、まずフレンドの画面で名前とコードを作る)
export function friendButton({ uid, code }, { myUid, myProfile, friends = [], requests = [] }) {
  if (!uid || uid === myUid || !code) return { label: '', action: 'none', disabled: true };
  const had = friends.find(f => f.uid === uid);
  if (had) return { label: had.mutual ? 'フレンドです' : '承認待ち', action: 'none', disabled: true };
  if (requests.some(r => r.uid === uid)) return { label: '承認する', action: 'accept', disabled: false };
  if (!myProfile) return { label: 'フレンド申請', action: 'goFriends', disabled: false };
  return { label: 'フレンド申請', action: 'request', disabled: false };
}
