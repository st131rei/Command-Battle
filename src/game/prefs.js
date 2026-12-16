// 端末に覚えておく小さな設定(セーブとは別)の読み書き。2026-12-16 main.js の各所にあったのをまとめた
// storage が無い・読み書きで例外が出る(プライベートブラウズなど)ときは、読めば null、書けば何もしない
export function readText(storage, key) {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}
export function writeText(storage, key, value) {
  try { storage?.setItem(key, value); } catch { /* 保存できなくても遊べる */ }
}
