import * as fb from '../net/firebase.js';
import { rankOf, MODES } from '../game/profile.js';
import { titleText } from '../game/shop.js';
import { flushRaid, nextSend } from '../game/raid-sync.js';
import { evSave } from '../game/event.js';
import { toast } from './modal.js';

// 人に見せるプロフィール(アイコン・一言・ランク・勝敗・称号)。フレンドとレイドのランキングで使う
export const pubOf = s => ({ icon: s.profile.icon, comment: s.profile.comment, rank: rankOf(s.playerExp).rank,
  records: Object.fromEntries(MODES.map(m => [m, s.records[m]])), title: titleText(s) });

// ランキングに出す自分: 名前・プロフィール・フレンドコード(コードはサーバーのプロフィールから)
async function raidProfile(save) {
  const uid = await fb.currentUid();
  const p = uid ? await fb.getProfile(uid).catch(() => null) : null;
  const name = (save.profile.name || p?.name || 'ななし').slice(0, 12);
  return { name, pub: pubOf(save), ...(p?.code ? { code: p.code } : {}) };
}

// まだ送れていないダメージを送る。30秒あける決まりなので、待つときは後でもう一度
let timer = null;
export async function sendRaid({ getSave, setSave, ev }) {
  clearTimeout(timer);
  const r = await flushRaid({ getSave, setSave, fb, ev, profile: await raidProfile(getSave()).catch(() => null) ?? { name: 'ななし' } });
  const st = evSave(getSave(), ev);
  if (r === 'wait' || (r === 'sent' && st.pendingDamage > 0)) {
    timer = setTimeout(() => sendRaid({ getSave, setSave, ev }), nextSend(st, Date.now(), ev).wait + 1000);
  }
  return r;
}

// 全員の合計ダメージを読む。読めなければ null
export async function fetchRaid(ev) {
  try { return { total: await fb.raidTotal(ev.id) }; } catch { return null; }
}

// ランキング: 上位 n 人と、自分の累計・順位(自分より多い人の数 + 1)
export async function fetchRanking(ev, n = 10) {
  try {
    const [top, uid, mine] = await Promise.all([fb.raidTop(ev.id, n), fb.currentUid(), fb.raidMine(ev.id)]);
    const higher = mine?.damage > 0 ? await fb.raidHigher(ev.id, mine.damage) : 0;
    return { top, uid, mine: mine?.damage || 0, higher };
  } catch { return null; }
}

// 挑む: 先に合計を読み、今のボスの Lv と残りで始める。読めなければ挑めない
export async function challengeRaid({ getSave, startRaid }, ev) {
  const r = await fetchRaid(ev);
  if (!r) { toast('通信できないので挑戦できません'); return; }
  startRaid(ev, r.total + evSave(getSave(), ev).pendingDamage);
}
