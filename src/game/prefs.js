// 端末に覚えておく小さな設定(セーブとは別)の読み書き。2026-12-16 main.js の各所にあったのをまとめた
// storage が無い・読み書きで例外が出る(プライベートブラウズなど)ときは、読めば null、書けば何もしない
export function readText(storage, key) {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}
export function writeText(storage, key, value) {
  try { storage?.setItem(key, value); } catch { /* 保存できなくても遊べる */ }
}
// JSON で覚えたもの。無い・空・壊れている・null なら fallback
export function readJson(storage, key, fallback) {
  const text = readText(storage, key);
  if (!text) return fallback;
  try { return JSON.parse(text) ?? fallback; } catch { return fallback; }
}
export function writeJson(storage, key, value) {
  writeText(storage, key, JSON.stringify(value));
}
