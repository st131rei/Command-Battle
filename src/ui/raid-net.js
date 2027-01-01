import * as fb from '../net/firebase.js';
import { rankOf, MODES, PROFILE_NAME_MAX } from '../game/profile.js';
import { titleText } from '../game/shop.js';
import { flushRaid, nextSend } from '../game/raid-sync.js';
import { evSave } from '../game/event.js';
import { EVENTS } from '../data/events.js';
import { rankFinalAt, rankOf as rankFrom, rankGift } from '../game/raid.js';
import { toast, openModal } from './modal.js';
import { CHARACTERS } from '../data/characters.js';
import { profileBadge } from './profile-screen.js';
import { friendButton } from '../game/friend-button.js';
import { el } from './dom.js';

export const NO_NAME = 'ななし';   // 名前が無いときにランキング・レイドへ出す名前

// 人に見せるプロフィール(アイコン・一言・ランク・勝敗・称号)。フレンドとレイドのランキングで使う
export const pubOf = s => ({ icon: s.profile.icon, comment: s.profile.comment, rank: rankOf(s.playerExp).rank,
  records: Object.fromEntries(MODES.map(m => [m, s.records[m]])), title: titleText(s) });

// 人のプロフィール(サーバーから読んだ pub)を札にする。知らない・隠しのアイコンは出さず、称号と一言は長さを切る
// フレンドの一覧とレイドのランキングで使う。comment は一言が無ければ ''
export function pubBadge(name, pub = {}) {
  const icon = typeof pub.icon === 'string' && Object.hasOwn(CHARACTERS, pub.icon) && !CHARACTERS[pub.icon].hidden ? pub.icon : '';
  const badge = profileBadge({ name, icon }, Number.isInteger(pub.rank) ? pub.rank : 1, typeof pub.title === 'string' ? pub.title.slice(0, 12) : '');
  const comment = typeof pub.comment === 'string' && pub.comment ? '「' + pub.comment.slice(0, 20) + '」' : '';
  return { badge, comment };
}

// ランキングに出す自分: 名前・プロフィール・フレンドコード(コードはサーバーのプロフィールから)
async function raidProfile(save) {
  const uid = await fb.currentUid();
  const p = uid ? await fb.getProfile(uid).catch(() => null) : null;
  const name = (save.profile.name || p?.name || NO_NAME).slice(0, PROFILE_NAME_MAX);
  return { name, pub: pubOf(save), ...(p?.code ? { code: p.code } : {}) };
}

// 1回の通信の上限。Firestore の setDoc は圏外だと失敗せずに待ち続けるので、時間切れは失敗として扱う
// (届いたかどうかは、次に送るときにサーバーの seq で確かめる)
const NET_MS = 10000;
const T = p => fb.withTimeout(p, NET_MS);
export const recordKill = (ev, lv, save) =>
  T(fb.raidKill(ev.id, lv, (save.profile?.name || NO_NAME).slice(0, PROFILE_NAME_MAX))).catch(() => {});
export const fetchKills = ev => T(fb.raidKills(ev.id)).catch(() => null);

const sendFb = { raidAdd: (...a) => T(fb.raidAdd(...a)), raidMine: id => T(fb.raidMine(id)) };

// まだ送れていないダメージを送る。30秒あける決まりなので、待つときは後でもう一度
let timer = null, sending = Promise.resolve();
// 送っている最中に合計を読むと、自分の分を二重に数えて見えるので、読むのは送り終わってから(2026-12-25 レビュー)
export function sendRaid(args) {
  const p = sending.then(() => sendOnce(args), () => sendOnce(args));
  sending = p.catch(() => {});
  return p;
}
async function sendOnce({ getSave, setSave, ev }) {
  clearTimeout(timer);
  const r = await flushRaid({ getSave, setSave, fb: sendFb, ev, profile: await T(raidProfile(getSave())).catch(() => null) ?? { name: NO_NAME } });
  const st = evSave(getSave(), ev);
  // 待つとき・残りがあるときは間をあけて続きを、失敗したときは1分後にもう一度(2026-12-25 レビュー)
  if (r === 'wait' || (r === 'sent' && (st.pendingDamage > 0 || st.inflight))) {
    timer = setTimeout(() => sendRaid({ getSave, setSave, ev }).catch(() => {}), nextSend(st, Date.now(), ev).wait + 1000);
  } else if (r === 'error') {
    timer = setTimeout(() => sendRaid({ getSave, setSave, ev }).catch(() => {}), 60 * 1000);
  }
  return r;
}

// 全員の合計ダメージを読む。読めなければ null。送っている途中なら終わるまで待つ(圏外で終わらないときは上限まで)
export async function fetchRaid(ev) {
  await T(sending).catch(() => {});
  try { return { total: await T(fb.raidTotal(ev.id)) }; } catch { return null; }
}

// ランキング: 上位 n 人と、自分の記録・順位(自分より多い人の数 + 1)
export async function fetchRanking(ev, n = 10, field = 'damage', mineName = '') {
  try {
    const [top, uid, mine] = await Promise.all([fb.raidTop(ev.id, n, field), fb.currentUid(), fb.raidMine(ev.id)]);
    const score = mine?.[field] || 0;
    const higher = score > 0 ? await fb.raidHigher(ev.id, score, field) : 0;
    // 上位に入っていなければ、自分の前後2人ずつ(順位は1人ずつ数える)
    let near = null;
    if (score > 0 && higher >= n) {
      const { above, below } = await fb.raidNear(ev.id, score, 2, field);
      const me = { uid, name: top.find(p => p.uid === uid)?.name ?? mineName, [field]: score, pub: {}, code: '' };
      const rows = [...above, me, ...below];
      const ranks = await Promise.all(rows.map(p => (p === me ? higher : fb.raidHigher(ev.id, p[field], field))));
      near = rows.map((p, i) => ({ ...p, rank: ranks[i] + 1 }));
    }
    return { top, uid, mine: score, higher, near };
  } catch { return null; }
}

// 挑む: 先に合計を読み、今のボスの Lv と残りで始める。読めなければ挑めない
// 読んでいる間は button を押せなくし、読み終わったときに押した画面(nav.current())から移っていれば始めない
let challenging = false;
export async function challengeRaid({ getSave, startRaid, nav = null, button = null }, ev) {
  if (challenging) return;
  challenging = true;
  const from = nav?.current();
  const label = button?.textContent;
  if (button) { button.disabled = true; button.textContent = '読み込み中…'; }
  let r;
  try { r = await fetchRaid(ev); } finally {
    challenging = false;
    if (button) { button.disabled = false; button.textContent = label; }
  }
  if (nav && nav.current() !== from) return;
  if (!r) { toast('通信できないので挑戦できません'); return; }
  startRaid(ev, r.total + evSave(getSave(), ev).pendingDamage);
}

// ランキングの行を長押し: その人のプロフィールと、フレンド申請のボタン
// p: { uid, name, pub, code }(raidTop の行)。goFriends(): フレンドの画面を開く(自分のプロフィールがまだ無いとき)
export async function showRaidProfile(p, { goFriends }) {
  const { badge, comment } = pubBadge(p.name, p.pub || {});
  let info = null;
  try {
    const myUid = await fb.currentUid();
    const [myProfile, mine, requests] = await Promise.all([fb.getProfile(myUid).catch(() => null), fb.friendIds(), fb.requests()]);
    const had = mine.find(f => f.uid === p.uid);
    const friends = had ? [{ uid: p.uid, mutual: await fb.isMutual(p.uid).catch(() => false) }] : [];
    info = { myUid, myProfile, friends, requests };
  } catch { /* 読めなければボタンを出さない */ }
  const btn = info ? friendButton({ uid: p.uid, code: p.code }, info) : { action: 'none', label: '' };
  const actions = [{ label: 'もどる' }];
  if (btn.label) {
    actions.push({ label: btn.label, primary: true, disabled: btn.disabled, onClick: async () => {
      if (btn.action === 'goFriends') { goFriends(); return; }
      try {
        if (btn.action === 'accept') { await fb.acceptRequest(p.uid); toast('フレンドになりました'); return; }
        if (await fb.lookupCode(p.code) !== p.uid) { toast('この人には申請できません'); return; }
        await fb.addFriend(p.uid, p.code, info.myProfile.name);
        toast('申請しました');
      } catch { toast('申請できませんでした'); }
    } });
  }
  openModal({ title: p.name || '名前なし', body: [badge, el('p', null, comment || '一言は未設定')], actions });
}

// 順位の報酬: 順位が決まったあと、まだ受け取っていなければ自分の順位を読んで BOX に積む(起動時に呼ぶ)
export async function claimRankGifts({ getSave, setSave, canEdit, onGift }, now = Date.now()) {
  for (const ev of EVENTS) {
    if (ev.kind !== 'raid' || !Number.isFinite(ev.start) || now < rankFinalAt(ev)) continue;
    const st = evSave(getSave(), ev);
    const fields = [];
    if (!st.rankClaimed) fields.push('damage');
    if (ev.bestRewards && !st.bestClaimed) fields.push('best');
    if (!fields.length) continue;
    try {
      // 順位が決まったかはサーバーの印で見る(端末の時計を進めても途中の順位で受け取れないように。2026-12-25 レビュー)
      if (!await fb.raidFinal(ev.id)) continue;
      const mine = await fb.raidMine(ev.id);
      for (const field of fields) {
        const score = mine?.[field] || 0;
        const rank = rankFrom(score, score > 0 ? await fb.raidHigher(ev.id, score, field) : 0);
        if (!canEdit()) return;
        const next = rankGift(getSave(), ev, rank, now, field);
        if (next !== getSave() && setSave(next).ok && rank) onGift?.();
      }
    } catch { /* 読めなければ次の起動で */ }
  }
}
