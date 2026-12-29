import { DAY } from '../data/events.js';
import { evSave, putEv } from './event.js';

// みんなで倒すレイド(2026-12-25): 自分のダメージをサーバーへ送る。送れなかった分は pendingDamage に残り、次に送り直す
// サーバーのルール: 1回に maxPerWrite まで、前回から30秒あける、開催中だけ、送るたびに番号(seq)を1つ進める
// 二重に足さないしくみ(2026-12-25 レビュー): 送る前に「送っている途中」(inflight: 番号と量)をセーブに書く。
// 送ったあとにセーブが書けずに閉じても、次はサーバーの番号を見て、もう足されていれば送らずに済ませる
export const SEND_GAP_MS = 31 * 1000;   // ルールは30秒。時計のずれの分だけ余らせる

export function nextSend(st, now, ev) {
  const delta = st.inflight ? st.inflight.delta : Math.min(st.pendingDamage || 0, ev.raid.maxPerWrite);
  if (!delta) return { delta: 0, wait: 0 };
  return { delta, wait: Math.max(0, (st.lastSent || 0) + SEND_GAP_MS - now) };
}

// 送れていたことにする: 送った量を減らし、番号を進める
const done = (save, ev, seq, delta, now) => {
  const st = evSave(save, ev);
  return putEv(save, ev, { ...st, pendingDamage: Math.max(0, st.pendingDamage - delta), sentSeq: seq, inflight: null, lastSent: now });
};

// fb: { raidAdd(evId, profile, delta, seq, best), raidMine(evId) -> { seq } | null }。profile: { name, pub, code }
export async function flushRaid({ getSave, setSave, fb, ev, now = Date.now(), profile }) {
  let st = evSave(getSave(), ev);
  if (!st.pendingDamage && !st.inflight) return 'none';
  if (now >= ev.start + ev.days * DAY) return 'closed';   // 終わったら送らない(サーバーも受け付けない)。端末の時計が進んでいるだけかもしれないので捨てない
  const { delta, wait } = nextSend(st, now, ev);
  if (!delta) return 'none';
  if (wait > 0) return 'wait';
  const job = st.inflight ?? { seq: st.sentSeq + 1, delta };
  if (!st.inflight && !setSave(putEv(getSave(), ev, { ...st, inflight: job })).ok) return 'error';
  try {
    await fb.raidAdd(ev.id, profile, job.delta, job.seq, Math.min(st.raidBest, ev.raid.maxPerWrite));
  } catch {
    // 断られた: 前に送れていたのか、番号がずれたのかをサーバーで確かめる
    const server = await fb.raidMine(ev.id).catch(() => undefined);
    if (server === undefined) return 'error';
    const seq = server?.seq || 0;
    if (seq >= job.seq) { setSave(done(getSave(), ev, job.seq, job.delta, now)); return 'sent'; }
    st = evSave(getSave(), ev);
    st.raidBest = Math.max(st.raidBest, server?.best || 0);
    // まだ足されていない。1回の上限を超える量(途中で上限が下がった)は何度送っても断られるので、pending に戻して分けて送る
    const inflight = job.delta > ev.raid.maxPerWrite ? null : { seq: seq + 1, delta: job.delta };
    setSave(putEv(getSave(), ev, { ...st, sentSeq: seq, inflight, lastSent: now }));
    return 'error';
  }
  setSave(done(getSave(), ev, job.seq, job.delta, Math.max(now, Date.now())));
  return 'sent';
}
