import { normalize, SAVE_VERSION } from './save.js';

// セーブの同期(2026-12-16 セーブのクラウド化。設計: docs/superpowers/specs/2026-12-16-cloud-save-design.md)
// クラウド(users/{uid}/private/save)が正本、端末の cb-save2 はその写し。動かせるのは最後に開いた1台だけ
export const SYNC_KEY = 'cb-sync';       // { uid, at, dirty }: 最後にクラウドと一致した時刻と、まだ送っていない変更があるか
export const DEVICE_KEY = 'cb-device';   // 端末の印(初めて開いたときに作る)
export const SEND_DELAY_MS = 5000;       // 最後の変更からこれだけたったら、まとめて送る

// クラウドに置く形。セーブは JSON の文字列のまま(項目が増えてもルールを直さなくて済む)
export const cloudDoc = (save, device, at) => ({ data: JSON.stringify(save), v: Number.isInteger(save?.v) ? save.v : SAVE_VERSION, at, device });

// 開いたとき・ログインした直後に、どちらのセーブを使うか。{ action: 'upload' | 'adopt' | 'newer', save }
// - クラウドに無い(か壊れている) → 端末のセーブを送る
// - session がこの端末のまま、同じ uid で、送っていない変更がある(前回、送る前に閉じた) → 端末のセーブを送る
// - それ以外 → クラウドを採用する(最後に遊んだ端末が送ったものなので、いちばん新しい)
// - クラウドが新しい版のデータ → どちらもしない(このページが古い。読み込み直してもらう)
export function decide({ local, cloud, sync, session, device, uid }) {
  if (!cloud) return { action: 'upload', save: local };
  if (Number.isInteger(cloud.v) && cloud.v > SAVE_VERSION) return { action: 'newer', save: local };
  let raw;
  try { raw = JSON.parse(cloud.data); } catch { raw = null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { action: 'upload', save: local };
  if (Number.isInteger(raw.v) && raw.v > SAVE_VERSION) return { action: 'newer', save: local };
  if (session?.device === device && sync?.uid === uid && sync?.dirty) return { action: 'upload', save: local };
  return { action: 'adopt', save: normalize(raw) };
}

// ---- 端末の記録 ----
export function deviceId(storage) {
  try {
    const have = storage?.getItem(DEVICE_KEY);
    if (typeof have === 'string' && /^[0-9a-z]{20,40}$/.test(have)) return have;
  } catch { /* 作り直す */ }
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  const id = [...b].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 32);
  try { storage?.setItem(DEVICE_KEY, id); } catch { /* 覚えられないだけ(次に開くと別の端末扱い) */ }
  return id;
}
export function loadSync(storage) {
  try {
    const o = JSON.parse(storage?.getItem(SYNC_KEY) ?? 'null');
    if (!o || typeof o.uid !== 'string' || !o.uid || typeof o.at !== 'number' || typeof o.dirty !== 'boolean') return null;
    return { uid: o.uid, at: o.at, dirty: o.dirty };
  } catch { return null; }
}
export function writeSync(storage, rec) { try { storage?.setItem(SYNC_KEY, JSON.stringify(rec)); } catch { /* 無視 */ } }

// ---- 送るタイミングのまとめ役 ----
// changed(): セーブが変わった(5 秒後にまとめて送る) / flush(): すぐ送る / stop(): もう送らない(別の端末で開かれた)
// send(): 今のセーブを送る Promise。失敗したら変更ありのまま(次の変更か flush でやり直す)
export function createSyncer({ send, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, delay = SEND_DELAY_MS }) {
  let dirty = false, timer = null, sending = null, stopped = false, again = false;
  const cancel = () => { if (timer !== null) { clearTimer(timer); timer = null; } };
  async function flush() {
    cancel();
    if (stopped || !dirty) return;
    if (sending) { again = true; return sending; }
    dirty = false;
    sending = (async () => {
      try { await send(); } catch (e) { dirty = true; throw e; } finally { sending = null; }
    })();
    try { await sending; } finally {
      if (again) { again = false; if (dirty && !stopped) { cancel(); timer = setTimer(() => { timer = null; flush().catch(() => {}); }, delay); } }
    }
  }
  return {
    changed() {
      if (stopped) return;
      dirty = true;
      if (sending) { again = true; return; }
      cancel();
      timer = setTimer(() => { timer = null; flush().catch(() => {}); }, delay);
    },
    flush,
    stop() { stopped = true; cancel(); },
    resume() { stopped = false; },
    dirty: () => dirty,
    now,
  };
}
