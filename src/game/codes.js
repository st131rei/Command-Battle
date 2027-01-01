// 部屋・フレンド・大会のコードの作り方と読み方(2027-01-02 まとめた)。長さと、何を許すかは使う側で決める
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 見間違えやすい I・O・0・1 を除く

export function makeCode(len, rng = Math.random) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[Math.min(CODE_CHARS.length - 1, Math.floor(rng() * CODE_CHARS.length))];
  return s;
}

// 入力を読む。小文字と空白を許す(hyphen: true ならハイフンも)。正しくなければ null。s は文字列
export function readCode(s, len, { hyphen = false } = {}) {
  const c = s.replace(hyphen ? /[\s-]+/g : /\s+/g, '').toUpperCase();
  return c.length === len && [...c].every(ch => CODE_CHARS.includes(ch)) ? c : null;
}
