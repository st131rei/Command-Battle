// アカウント(2026-12-16 セーブのクラウド化): 名前+パスワードのログイン ID と、ログイン方法の一覧
// Firebase の「メール/パスワード」を使い、名前をメールアドレスの形に変えて ID にする(メールは送らない)
// 日本語はメールアドレスに使えず、@ の前は 64 文字までなので、名前をそろえてからハッシュにする
export const PASSWORD_MIN = 6;   // Firebase の決まり
const LOGIN_DOMAIN = 'command-battle.invalid';

// 表記ゆれ(全角/半角・前後の空白・空白の連続・大文字小文字)で別人にならないようにそろえる
export const cleanLoginName = name => String(name ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

// 名前+パスワードの入力の問題(無ければ '')。kind: 'link' = 設定する(2つのパスワードを比べる) / 'login'
export function passwordProblem(name, pw, pw2, kind) {
  if (!cleanLoginName(name)) return '名前を入れてください';
  if (pw.length < PASSWORD_MIN) return `パスワードは${PASSWORD_MIN}文字以上にしてください`;
  if (kind === 'link' && pw !== pw2) return '2つのパスワードが違います';
  return '';
}

export async function loginEmail(name) {
  const key = cleanLoginName(name);
  if (!key) throw new Error('名前がありません');
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 32)}@${LOGIN_DOMAIN}`;
}

// ログイン方法: Firebase のユーザーの providerData から
export function methodsOf(user) {
  const ids = (user?.providerData || []).map(p => p?.providerId);
  const google = ids.includes('google.com'), password = ids.includes('password');
  return { google, password, any: google || password };
}

// 通信できないときの文言(どの画面でも同じ)
export const NET_DOWN = '通信できません。電波を確かめてください';

// Firebase のエラーを画面の言葉に。メール列挙保護がオンだと、名前違い・パスワード違いは invalid-credential にまとめられる
export function authMessage(e) {
  const c = e?.code || '';
  if (c.includes('email-already-in-use') || c.includes('credential-already-in-use')) return 'その名前はもう使われています。名前を変えてから設定してください';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') || c.includes('invalid-email') || c.includes('invalid-login')) return '名前かパスワードが違います';
  if (c.includes('weak-password')) return `パスワードは${PASSWORD_MIN}文字以上にしてください`;
  if (c === 'unsynced') return 'まだ送れていないデータがあります。電波のよい所で、もう一度ためしてください';
  if (c.includes('network') || c.includes('unavailable')) return NET_DOWN;
  if (c.includes('operation-not-allowed')) return '名前とパスワードのログインは、まだ使えません。Google で連携してください';
  if (c.includes('too-many-requests')) return '何度も失敗したので、しばらく待ってからもう一度ためしてください';
  if (c.includes('requires-recent-login')) return '一度ログインし直してから変えてください';
  if (c.includes('popup-blocked')) return 'ポップアップが止められました。もう一度押してください';
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return '連携をやめました';
  return 'うまくいきませんでした。もう一度ためしてください' + (c ? `(${c})` : '');
}
