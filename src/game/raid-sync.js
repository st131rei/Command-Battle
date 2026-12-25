import { DAY } from '../data/events.js';
import { evSave, putEv } from './event.js';

// みんなで倒すレイド(2026-12-25): 自分のダメージをサーバーへ送る。送れなかった分は pendingDamage に残り、次に送り直す
// サーバーのルール: 1回に maxPerWrite まで、前回から30秒あける、開催中だけ
export const SEND_GAP_MS = 30 * 1000;

export function nextSend(st, now, ev) {
  const delta = Math.min(st.pendingDamage || 0, ev.raid.maxPerWrite);
  if (!delta) return { delta: 0, wait: 0 };
  return { delta, wait: Math.max(0, (st.lastSent || 0) + SEND_GAP_MS - now) };
}

// fb: { raidAdd(evId, profile, delta) }。profile: { name, pub, code }
export async function flushRaid({ getSave, setSave, fb, ev, now = Date.now(), profile }) {
  const st = evSave(getSave(), ev);
  if (!st.pendingDamage) return 'none';
  if (now >= ev.start + ev.days * DAY) {
    setSave(putEv(getSave(), ev, { ...st, pendingDamage: 0 }));
    return 'closed';
  }
  const { delta, wait } = nextSend(st, now, ev);
  if (wait > 0) return 'wait';
  try {
    await fb.raidAdd(ev.id, profile, delta);
  } catch {
    return 'error';
  }
  const cur = evSave(getSave(), ev);   // 送っている間に増えた分は残す
  setSave(putEv(getSave(), ev, { ...cur, pendingDamage: Math.max(0, cur.pendingDamage - delta), lastSent: now }));
  return 'sent';
}
