import { normalize, SAVE_VERSION } from './save.js';

// セーブの同期(2026-12-16 セーブのクラウド化。設計: docs/superpowers/specs/2026-12-16-cloud-save-design.md)
// クラウド(users/{uid}/private/save)が正本、端末の cb-save2 はその写し。動かせるのは最後に開いた1台だけ
export const canPreviewHome = (hasSave, record) => hasSave && !!record;
export const canChangeSave = (syncing, blocked) => !syncing && !blocked;

export const SYNC_KEY = 'cb-sync';       // { uid, at, dirty }: 最後にクラウドと一致した時刻と、まだ送っていない変更があるか
export const DEVICE_KEY = 'cb-device';   // 端末の印(初めて開いたときに作る)
export const SEND_DELAY_MS = 5000;       // 最後の変更からこれだけたったら、まとめて送る

// クラウドに置く形。セーブは JSON の文字列のまま(項目が増えてもルールを直さなくて済む)
export const cloudDoc = (save, device, at) => ({ data: JSON.stringify(save), v: Number.isInteger(save?.v) ? save.v : SAVE_VERSION, at, device });

// 開いたとき・ログインした直後に、どちらのセーブを使うか。{ action: 'upload' | 'adopt' | 'choose' | 'newer', save, cloud? }
// choose: 一度もこのアカウントと同期していない端末に育成があり、クラウドにもある(画面で選んでもらう。save = 端末、cloud = クラウド)
// - クラウドに無い(か壊れている) → 端末のセーブを送る
// - session がこの端末のまま、同じ uid で、送っていない変更がある(前回、送る前に閉じた) → 端末のセーブを送る
// - それ以外 → クラウドを採用する(最後に遊んだ端末が送ったものなので、いちばん新しい)
// - クラウドが新しい版のデータ → どちらもしない(このページが古い。読み込み直してもらう)
// 育成したことがあるか(手持ちのキャラがいる)。新しい端末の初期状態なら false
export const hasProgress = save => !!save && Object.keys(save.roster || {}).length > 0;

export function decide({ local, cloud, sync, session, device, uid }) {
  if (!cloud) return { action: 'upload', save: local };
  if (Number.isInteger(cloud.v) && cloud.v > SAVE_VERSION) return { action: 'newer', save: local };
  let raw;
  try { raw = JSON.parse(cloud.data); } catch { raw = null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { action: 'upload', save: local };
  if (Number.isInteger(raw.v) && raw.v > SAVE_VERSION) return { action: 'newer', save: local };
  // (claim の後で止まった端末が古い分を送らないように、クラウドを採用すると決めたら claim の前に dirty を消す。account-screen の openSync)
  if (session?.device === device && sync?.uid === uid && sync?.dirty) return { action: 'upload', save: local };
  // 一度もこのアカウントと同期していない端末に育成がある: 黙って消さず、どちらを使うか選んでもらう(レビュー)
  if (sync?.uid !== uid && hasProgress(local)) return { action: 'choose', save: local, cloud: normalize(raw) };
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
  let dirty = false, timer = null, sending = null, stopped = false, urgent = false, fails = 0;
  const cancel = () => { if (timer !== null) { clearTimer(timer); timer = null; } };
  // 失敗が続いたら、送り直す間を 5 秒 → 10 秒 → 20 秒 … 最長 5 分に空ける(圏外で書き込みを積み上げない。レビュー2)
  const wait = () => Math.min(5 * 60 * 1000, delay * 2 ** Math.min(fails, 10));
  const later = () => { if (stopped) return; cancel(); timer = setTimer(() => { timer = null; flush().catch(() => {}); }, wait()); };
  async function flush() {
    cancel();
    if (stopped || !dirty) return;
    // 送っている最中: 終わったら待たずにもう一度送る(画面が隠れた・ガチャを続けて引いた。レビュー)
    if (sending) { urgent = true; return sending.catch(() => {}); }
    dirty = false;
    sending = send();
    let failed = null;
    try { await sending; } catch (e) { failed = e; dirty = true; } finally { sending = null; }
    if (stopped) { if (failed) throw failed; return; }
    if (failed) {
      urgent = false;
      // 前の書き込みがまだ届いていない(pending)は失敗に数えない。届いたら kick で送る(レビュー3)
      if (failed.code !== 'pending') { later(); fails++; }   // 1回目の送り直しは 5 秒後、次は 10 秒後…
      throw failed;
    }
    fails = 0;
    if (dirty) {
      if (urgent) { urgent = false; flush().catch(() => {}); return; }   // 次の送信は待たない(呼んだ側は1回目の完了で戻る)
      later();   // 送っている間に変わった分は、いつもどおり5秒後
    }
  }
  return {
    changed() {
      if (stopped) return;
      dirty = true;
      // 送っている最中なら、送り終わったときに予約する。送り直しの予約があれば延ばさない(遊び続けても送られるように。レビュー3)
      if (!sending && timer === null) later();
      else if (!sending && fails === 0) later();
    },
    flush,
    // 送っている最中の分も、まだ送っていない分も、全部届くまで待つ。届かなければ投げる(アカウントを切り替える前。2026-12-18 レビュー)
    async settle() {
      for (let i = 0; i < 5; i++) {
        if (sending) { await sending; continue; }
        if (!dirty) return;
        await flush();
      }
      if (sending || dirty) throw new Error('unsynced');
    },
    // 前の書き込みが届いた・電波が戻った: 間を空けるのをやめて、変更があればすぐ送る
    kick() { fails = 0; if (dirty && !stopped) flush().catch(() => {}); },
    stop() { stopped = true; cancel(); },
    resume() { stopped = false; },
    dirty: () => dirty,
    busy: () => sending !== null,
    now,
  };
}

export const saveDiffers = (prev, next) => JSON.stringify(prev) !== JSON.stringify(next);

// ok は「変更が効いたか」。端末に書けなかっただけ(storage)は、メモリとクラウドには効いているので ok のまま warning を付ける
export function saveResult({ blocked = false, written = true, newer = false }) {
  if (blocked) return { ok: false, reason: 'blocked' };
  if (!written && newer) return { ok: false, reason: 'stale' };
  if (!written) return { ok: true, warning: 'storage' };
  return { ok: true };
}
