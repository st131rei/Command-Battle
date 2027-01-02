// Firebase(匿名ログイン + 任意の Google 連携 + Firestore)のアダプタ。2026-12-14
// SDK は Google の配布サーバーから読み込む(2026-12-16 から、セーブのクラウド化のため起動時に必ず読み込む)
import { methodsOf, loginEmail } from './account.js';
import { pickConfig } from './firebase-config.js';
import { makeCode, readCode } from '../game/codes.js';
import { toMs } from '../game/friends.js';
import { sameOutcome } from '../game/tournament.js';

const V = '12.12.0';
const SDK = name => `https://www.gstatic.com/firebasejs/${V}/firebase-${name}.js`;
const CONFIG = pickConfig(globalThis.location?.hostname);   // 本番 / 開発用(firebase-config.js)

// 通信の時間切れ。Firestore は圏外だと失敗せずに待ち続けることがあるので、画面が止まらないように上限を付ける
// 時間切れは code: 'network-timeout' のエラーで断る(元の処理は止まらず、後で届くこともある)
export const NET_MS = 12000;   // 画面で待つ通信の上限(ふつうの画面はこれを使う)
export function withTimeout(p, ms) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'network-timeout' })), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

const INTENT_KEY = 'googleRedirect';
let redirectRead = null;
let redirectResult = null;

export function isStandalone(ios, displayMode) {
  return ios === true || displayMode === true;
}

function googleFailure(A, error) {
  const cred = error?.code === 'auth/credential-already-in-use' && A.GoogleAuthProvider.credentialFromError(error);
  return cred ? { conflict: cred } : { error };
}

async function readRedirect(A, auth) {
  try {
    const result = await A.getRedirectResult(auth);
    if (result) redirectResult = { uid: result.user.uid };
  } catch (e) {
    redirectResult = googleFailure(A, e);
  }
}

export function takeGoogleRedirect() {
  const result = redirectResult;
  redirectResult = null;
  let context;
  try {
    const saved = sessionStorage.getItem(INTENT_KEY);
    sessionStorage.removeItem(INTENT_KEY);
    if (saved) context = JSON.parse(saved);
  } catch { /* 保存領域を使えないときも通常の起動を続ける */ }
  return result && context ? { ...context, ...result } : null;
}

let ready = null;
// { A: auth モジュール, F: firestore モジュール, auth, db }
function load() {
  ready ??= (async () => {
    const [appM, A, F] = await Promise.all([import(SDK('app')), import(SDK('auth')), import(SDK('firestore'))]);
    const app = appM.initializeApp(CONFIG);
    const auth = A.getAuth(app);
    await A.setPersistence(auth, A.browserLocalPersistence).catch(() => {});
    const db = F.getFirestore(app);
    // 前回のログインを読み終えるのを待つ。無ければ匿名で入る
    await new Promise(res => { const off = A.onAuthStateChanged(auth, () => { off(); res(); }); });
    // 匿名ユーザーを作る前に、連携を始めたユーザーで結果を受け取る。再試行でも一度だけ。
    redirectRead ??= readRedirect(A, auth);
    await redirectRead;
    if (!auth.currentUser) await A.signInAnonymously(auth);
    return { A, F, auth, db };
  })();
  ready.catch(() => { ready = null; });   // 失敗したら次に呼ばれたときやり直す
  return ready;
}

const me = async () => { const c = await load(); return { ...c, uid: c.auth.currentUser.uid }; };
const isGoogle = user => user.providerData.some(p => p.providerId === 'google.com');

export async function connect() {
  const { auth, uid } = await me();
  return { uid, google: isGoogle(auth.currentUser) };
}

// Google と連携する。すでに別のアカウントで連携済みの Google なら、切り替えずに { conflict: cred } を返す
// (切り替えると今の端末のフレンドと記録から離れるので、画面で確かめてから switchTo を呼ぶ)
export async function linkGoogle(intent, code) {
  const { A, auth } = await load();
  const provider = new A.GoogleAuthProvider();
  if (isStandalone(navigator.standalone, globalThis.matchMedia?.('(display-mode: standalone)').matches)) {
    sessionStorage.setItem(INTENT_KEY, JSON.stringify({ intent, code }));
    try {
      return await A.linkWithRedirect(auth.currentUser, provider);
    } catch (e) {
      sessionStorage.removeItem(INTENT_KEY);
      throw e;
    }
  }
  try {
    await A.linkWithPopup(auth.currentUser, provider);
    return { uid: auth.currentUser.uid };
  } catch (e) {
    const result = googleFailure(A, e);
    if (result.error) throw e;
    return result;
  }
}
export async function switchTo(cred) {
  const { A, auth } = await load();
  await A.signInWithCredential(auth, cred);
  return { uid: auth.currentUser.uid };
}

export async function sendFeedback(data) {
  const { F, db } = await load();
  await F.addDoc(F.collection(db, 'feedback'), { ...data, at: F.serverTimestamp() });   // 時刻はサーバーの時計(端末の時計がずれていても断られない)
}

// ---- プロフィール ----
export async function getProfile(uid) {
  const { F, db } = await load();
  const s = await F.getDoc(F.doc(db, 'users', uid));
  return s.exists() ? profileOf(s.data()) : null;
}
// stamp: サーバーの時刻を入れる項目の名前(seen・last。端末の時計がずれていても断られないように。2027-01-02 レビュー)
export async function saveProfile(data, stamp = []) {
  const { F, db, uid } = await me();
  const doc = { ...data };
  for (const k of stamp) doc[k] = F.serverTimestamp();
  await F.setDoc(F.doc(db, 'users', uid), doc, { merge: true });
}
// 読むとき: seen・last を数(ミリ秒)に直す(サーバーの時刻でも、前に端末の時計で書いた数でも)
const profileOf = d => ({ ...d, ...('seen' in d ? { seen: toMs(d.seen) } : {}), ...('last' in d ? { last: toMs(d.last) } : {}) });
// コードを自分のものにする。もう使われていたら false
export async function claimCode(code) {
  const { F, db, uid } = await me();
  const ref = F.doc(db, 'codes', code);
  return F.runTransaction(db, async tx => {
    if ((await tx.get(ref)).exists()) return false;
    tx.set(ref, { uid });
    return true;
  });
}
export async function lookupCode(code) {
  const { F, db } = await load();
  const s = await F.getDoc(F.doc(db, 'codes', code));
  return s.exists() ? s.data().uid : null;
}

// ---- フレンド ----
// 自分の一覧に入れて、相手に申請を送る。相手が承認する(相手の一覧にも入る)とフレンド
export async function addFriend(fid, code, myName) {
  const { F, db, uid } = await me();
  const b = F.writeBatch(db);
  const at = F.serverTimestamp();   // 時刻はサーバーの時計(端末の時計がずれていても断られない。2027-01-02 レビュー)
  b.set(F.doc(db, 'users', uid, 'friends', fid), { at, code });
  b.set(F.doc(db, 'users', fid, 'requests', uid), { at, name: myName });
  await b.commit();
}
// 申請を承認する(自分の一覧に入れて、申請を消す)
export async function acceptRequest(fid) {
  const { F, db, uid } = await me();
  const b = F.writeBatch(db);
  b.set(F.doc(db, 'users', uid, 'friends', fid), { at: F.serverTimestamp() });
  b.delete(F.doc(db, 'users', uid, 'requests', fid));
  await b.commit();
}
export async function declineRequest(fid) {
  const { F, db, uid } = await me();
  await F.deleteDoc(F.doc(db, 'users', uid, 'requests', fid));
}
export async function requests() {
  const { F, db, uid } = await me();
  const s = await F.getDocs(F.collection(db, 'users', uid, 'requests'));
  return s.docs.map(d => ({ uid: d.id, ...d.data(), at: toMs(d.data().at) }));
}
// 相手も自分を一覧に入れているか(承認済みか)
export async function isMutual(fid) {
  const { F, db, uid } = await me();
  return (await F.getDoc(F.doc(db, 'users', fid, 'friends', uid))).exists();
}
export async function removeFriend(fid) {
  const { F, db, uid } = await me();
  const b = F.writeBatch(db);
  b.delete(F.doc(db, 'users', uid, 'friends', fid));
  b.delete(F.doc(db, 'users', fid, 'friends', uid));
  b.delete(F.doc(db, 'users', fid, 'requests', uid));   // 承認待ちの申請も取り消す
  b.delete(F.doc(db, 'users', uid, 'requests', fid));   // 相手からの申請が残っていれば消す(解除した相手がプロフィールを読めないように)
  await b.commit();
}
export async function friendIds() {
  const { F, db, uid } = await me();
  const s = await F.getDocs(F.collection(db, 'users', uid, 'friends'));
  return s.docs.map(d => ({ uid: d.id, code: d.data().code || '' }));
}

// ---- 勝敗 ----
export async function addResult(pair, { winner }) {
  const { F, db, uid } = await me();
  await F.addDoc(F.collection(db, 'pairs', pair, 'results'), { mode: 'rt', winner, by: uid, at: F.serverTimestamp() });
}

// ---- みんなで倒すレイド(2026-12-25) ----
// raids/{evId}/players/{uid} = { name, damage, best, seq, at, pub, code }。damage は自分の累計(ルールで増えるだけ)
const raidPlayers = (F, db, evId) => F.collection(db, 'raids', evId, 'players');
// seq: 送った回数(1, 2, 3…)。ルールで1つずつしか進められないので、同じ分を二重に足せない
export async function raidAdd(evId, { name, pub, code }, delta, seq, best) {
  const { F, db, uid } = await me();
  const data = { name, damage: F.increment(delta), best, seq, at: F.serverTimestamp() };
  if (pub) data.pub = pub;
  if (code) data.code = code;
  await F.setDoc(F.doc(raidPlayers(F, db, evId), uid), data, { merge: true });
}
export async function raidKill(evId, lv, name) {
  const { F, db, uid } = await me();
  await F.setDoc(F.doc(db, 'raids', evId, 'kills', String(lv)), { uid, name, at: F.serverTimestamp() });
}
export async function raidKills(evId) {
  const { F, db } = await load();
  const kills = F.collection(db, 'raids', evId, 'kills');
  const snapshot = await F.getDocsFromServer(F.query(kills, F.orderBy('at', 'desc'), F.limit(30)));
  return snapshot.docs.map(d => ({ lv: d.id, name: d.data().name }));
}
export async function raidTotal(evId) {
  const { F, db } = await load();
  const s = await F.getAggregateFromServer(raidPlayers(F, db, evId), { t: F.sum('damage') });
  return Number(s.data().t) || 0;
}
const raidRow = d => ({ uid: d.id, name: d.data().name, damage: d.data().damage, best: d.data().best, pub: d.data().pub || {}, code: d.data().code || '' });
export async function raidTop(evId, n, field = 'damage') {
  const { F, db } = await load();
  const s = await F.getDocs(F.query(raidPlayers(F, db, evId), F.where(field, '>', 0), F.orderBy(field, 'desc'), F.limit(n)));
  return s.docs.map(raidRow);
}
// 自分のすぐ上と下の n 人ずつ(多い順)。ランキングの11位より下で、近いライバルを見せる(2026-12-30)
export async function raidNear(evId, score, n, field = 'damage') {
  const { F, db } = await load();
  const col = raidPlayers(F, db, evId);
  const [up, down] = await Promise.all([
    F.getDocs(F.query(col, F.where(field, '>', score), F.orderBy(field, 'asc'), F.limit(n))),
    F.getDocs(F.query(col, F.where(field, '<', score), F.where(field, '>', 0), F.orderBy(field, 'desc'), F.limit(n))),
  ]);
  return { above: up.docs.map(raidRow).reverse(), below: down.docs.map(raidRow) };
}
export async function raidHigher(evId, damage, field = 'damage') {
  const { F, db } = await load();
  const s = await F.getCountFromServer(F.query(raidPlayers(F, db, evId), F.where(field, '>', damage)));
  return s.data().count;
}
// サーバーから読む(圏外で手元の書きかけを読むと、まだ届いていない分を「送れた」と思ってしまうので)
export async function raidMine(evId) {
  const { F, db, uid } = await me();
  const s = await F.getDocFromServer(F.doc(raidPlayers(F, db, evId), uid));
  return s.exists() ? { damage: s.data().damage || 0, best: s.data().best || 0, seq: s.data().seq || 0, at: s.data().at?.toMillis?.() ?? 0 } : null;
}
// 順位が決まったか: raids/{evId} の final(終わったあと、ズルの記録を消してからコンソールで true にする)
export async function raidFinal(evId) {
  const { F, db } = await load();
  const s = await F.getDoc(F.doc(db, 'raids', evId));
  return s.exists() && s.data().final === true;
}

// 通信(TURN)の設定を書く形(申し込み・大会の試合の文書に入れる)と、読む形。どちらかが無ければ書かない
const turnFields = turn => (turn?.app && turn?.key ? { turnApp: turn.app, turnKey: turn.key } : {});
export const turnOf = doc => ({ app: doc?.turnApp || '', key: doc?.turnKey || '' });

// ---- 対戦の申し込み ----
// turn: 部屋を作った人の通信(TURN)の設定。受けた人もこれでつなぐ(申し込みは2人にしか読めない)
export async function sendInvite({ to, room, deep, turn = {} }) {
  const { F, db, uid } = await me();
  const data = { from: uid, to, room, at: F.serverTimestamp(), state: 'wait' };
  if (deep === true) data.deep = true;
  const r = await F.addDoc(F.collection(db, 'invites'), { ...data, ...turnFields(turn) });
  return r.id;
}
export async function setInvite(id, state) {
  const { F, db } = await load();
  await F.updateDoc(F.doc(db, 'invites', id), { state });
}
export async function dropInvite(id) {
  const { F, db } = await load();
  await F.deleteDoc(F.doc(db, 'invites', id)).catch(() => {});
}
// 自分あての申し込みを見張る。cb([{ id, ...data }])。戻り値で見張りをやめる
export async function watchInvites(cb) {
  const { F, db, uid } = await me();
  return F.onSnapshot(F.query(F.collection(db, 'invites'), F.where('to', '==', uid)),
    s => cb(s.docs.map(d => ({ id: d.id, ...d.data(), at: toMs(d.data().at) }))), () => {});   // at はサーバーの時刻。数に直して渡す
}
// 送った申し込み1件を見張る(受けた・断った)
export async function watchInvite(id, cb) {
  const { F, db } = await load();
  return F.onSnapshot(F.doc(db, 'invites', id), s => cb(s.exists() ? s.data() : null), () => {});
}

// ---- アカウントとクラウドのセーブ(2026-12-16 セーブのクラウド化) ----
// 今のアカウント: { uid, google, password, any }(any: ログイン方法が1つでもあるか)
export async function account() {
  const { auth } = await load();
  return { uid: auth.currentUser.uid, ...methodsOf(auth.currentUser) };
}
// 今の匿名アカウントに「名前+パスワード」を足す(uid はそのまま)
export async function linkPassword(name, password) {
  const { A, auth } = await load();
  const cred = A.EmailAuthProvider.credential(await loginEmail(name), password);
  await A.linkWithCredential(auth.currentUser, cred);
  return account();
}
// 新しい端末で、名前+パスワードのアカウントに入る(今の匿名アカウントからは離れる)
export async function signInPassword(name, password) {
  const { A, auth } = await load();
  await A.signInWithEmailAndPassword(auth, await loginEmail(name), password);
  return account();
}
// パスワードを変える。Firebase は直近のログインを求めるので、今のパスワードで確かめ直してから(レビュー)
export async function changePassword(current, password) {
  const { A, auth } = await load();
  const user = auth.currentUser;
  await A.reauthenticateWithCredential(user, A.EmailAuthProvider.credential(user.email, current));
  await A.updatePassword(user, password);
}
// 今ログインしているアカウントの uid(同期を始めたアカウントのままか確かめる)
export async function currentUid() { const { auth } = await load(); return auth.currentUser?.uid || ''; }
// Google でログイン(新しい端末)。その Google がもう別のアカウントに付いていれば、そちらに切り替える
export async function loginGoogle() {
  const r = await linkGoogle('login');
  if (r.conflict) await switchTo(r.conflict);
  return account();
}
const privateDoc = async name => { const { F, db, uid } = await me(); return { F, ref: F.doc(db, 'users', uid, 'private', name) }; };
export async function readSession() {
  const { F, ref } = await privateDoc('session');
  const s = await F.getDoc(ref);
  return s.exists() ? s.data() : null;
}
// 開いたときの「読む → 決める → この端末を今遊んでいる端末にする(と、必要なら送る)」を1つのトランザクションで(レビュー3)
// plan(session, cloud) → { claim, upload?: { data, v, device }, ... }。claim が false なら何も書かない(新しい版のデータなど)
// トランザクションは圏外だと積まれずに失敗するので、後から claim が届いてほかの端末を追い出すことがない。間に書かれたら読み直してやり直す
export async function claimTx(device, plan) {
  const { F, db, uid } = await me();
  const sRef = F.doc(db, 'users', uid, 'private', 'session'), cRef = F.doc(db, 'users', uid, 'private', 'save');
  return F.runTransaction(db, async tx => {
    const s = await tx.get(sRef), c = await tx.get(cRef);
    const r = plan(s.exists() ? s.data() : null, c.exists() ? c.data() : null);
    if (r.claim) {
      tx.set(sRef, { device, at: F.serverTimestamp() });   // 時刻はサーバーの時計(端末の時計がずれていても断られない。レビュー)
      if (r.upload) tx.set(cRef, { ...r.upload, at: F.serverTimestamp() });
    }
    return r;
  });
}
export async function readCloudSave() {
  const { F, ref } = await privateDoc('save');
  const s = await F.getDoc(ref);
  return s.exists() ? s.data() : null;
}
// { data, v, at, device }。今遊んでいる端末でなければ、ルールで断られる(permission-denied)
export async function writeCloudSave(doc) {
  const { F, ref } = await privateDoc('save');
  await F.setDoc(ref, { ...doc, at: F.serverTimestamp() });
}
// 「今遊んでいる端末」を見張る。cb(session | null)。戻り値で見張りをやめる
export async function watchSession(cb) {
  const { F, ref } = await privateDoc('session');
  return F.onSnapshot(ref, s => cb(s.exists() ? s.data() : null), () => {});
}

export function friendSwitchMessage(code) {
  return `この Google アカウントは、別のプレイヤーデータで連携済みです。\nそちらに切り替えると、今のフレンドコード(${code})・フレンド・記録と、この端末のセーブ(ガチャ・育成)は、切り替えた先のデータになります(元に戻せません)。\n切り替えますか？`;
}

// ---- 大会(2027-01-02) ----
// tournaments/{code} = { owner, at, state: 'open'|'running'|'done', players: { uid: 名前 }, seed, groups }
// groups は uid の配列の配列。Firestore は配列の中に配列を置けないので、組ごとに 'uid,uid,uid' の文字列にして書く
// tournaments/{code}/matches/{mid} = { a, b, room, result, at }
const TOUR_CODE_LEN = 6;
const tourRef = (F, db, code) => F.doc(db, 'tournaments', code);
const matchRef = (F, db, code, mid) => F.doc(db, 'tournaments', code, 'matches', mid);
const tourOf = (code, d) => ({ ...d, code, players: d.players || {}, groups: Array.isArray(d.groups) ? d.groups.map(g => String(g).split(',').filter(Boolean)) : null });
export const makeTourCode = (rng = Math.random) => makeCode(TOUR_CODE_LEN, rng);
export const normalizeTourCode = s => (typeof s === 'string' ? readCode(s, TOUR_CODE_LEN, { hyphen: true }) : null);
// 大会を作る。使われていないコードが見つかるまで引き直す
export async function createTour(name) {
  const { F, db, uid } = await me();
  for (let i = 0; i < 6; i++) {
    const code = makeTourCode();
    const ref = tourRef(F, db, code);
    const ok = await F.runTransaction(db, async tx => {
      if ((await tx.get(ref)).exists()) return false;
      tx.set(ref, { owner: uid, at: Date.now(), state: 'open', players: { [uid]: name } });
      return true;
    });
    if (ok) return code;
  }
  throw Object.assign(new Error('code'), { code: 'tour-code' });
}
// 大会に入る。もう入っていれば何もしない。無い大会は code: 'not-found'、締め切った後は code: 'tour-closed'
// 締め切りと行き違っても断られないように、サーバーの最新で確かめて書く
export async function joinTour(code, name) {
  const { F, db, uid } = await me();
  const ref = tourRef(F, db, code);
  return F.runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!s.exists()) throw Object.assign(new Error('not-found'), { code: 'not-found' });
    const d = s.data();
    if (d.players?.[uid]) return tourOf(code, d);
    if (d.state !== 'open') throw Object.assign(new Error('closed'), { code: 'tour-closed' });
    tx.update(ref, new F.FieldPath('players', uid), name);
    return tourOf(code, { ...d, players: { ...d.players, [uid]: name } });
  });
}
// 待合から外す(本人が抜ける / 作った人が外す)。締め切った後は code: 'tour-closed'
export async function leaveTour(code, who) {
  const { F, db } = await me();
  const ref = tourRef(F, db, code);
  await F.runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!s.exists()) return;
    if (s.data().state !== 'open') throw Object.assign(new Error('closed'), { code: 'tour-closed' });
    if (!s.data().players?.[who]) return;
    tx.update(ref, new F.FieldPath('players', who), F.deleteField());
  });
}
// 大会を見張る。cb(大会 | null)。戻り値で見張りをやめる
export async function watchTour(code, cb, onError = () => {}) {
  const { F, db } = await load();
  return F.onSnapshot(tourRef(F, db, code), s => cb(s.exists() ? tourOf(code, s.data()) : null), onError);
}
// 作った人が締め切って始める。組はサーバーの最新の参加者から作る(build(uid の配列) → { seed, groups })
// 戻り値は組に入った人数。もう始まっていれば code: 'tour-closed'
export async function startTour(code, build) {
  const { F, db } = await load();
  const ref = tourRef(F, db, code);
  return F.runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!s.exists()) throw Object.assign(new Error('not-found'), { code: 'not-found' });
    if (s.data().state !== 'open') throw Object.assign(new Error('closed'), { code: 'tour-closed' });
    const ids = Object.keys(s.data().players || {});
    const { seed, groups } = build(ids);
    tx.update(ref, { state: 'running', seed, groups: groups.map(g => g.join(',')) });
    return ids.length;
  });
}
// 作った人の通信(TURN)の設定を大会に置く / 読む(参加者だけが読める)。設定の無い人どうしの試合もつながるように
const tourTurnRef = (F, db, code) => F.doc(db, 'tournaments', code, 'secret', 'turn');
export async function setTourTurn(code, turn) {
  if (!turn?.app || !turn?.key) return;
  const { F, db } = await load();
  await F.setDoc(tourTurnRef(F, db, code), turnFields(turn));
}
export async function getTourTurn(code) {
  const { F, db } = await load();
  const s = await F.getDoc(tourTurnRef(F, db, code));
  return turnOf(s.exists() ? s.data() : null);
}
// 試合を見張る。cb({ mid: { a, b, room, result, at } })
export async function watchMatches(code, cb, onError = () => {}) {
  const { F, db } = await load();
  return F.onSnapshot(F.collection(db, 'tournaments', code, 'matches'),
    s => cb(Object.fromEntries(s.docs.map(d => [d.id, d.data()]))), onError);
}
// a(部屋を作った人)が部屋コードを書く。b の端末はこれを見て入る
// turn: a の通信(TURN)の設定。b もこれでつなぐ(フレンド対戦の申し込みと同じ。試合は参加者にしか読めない)
export async function setMatchRoom(code, mid, { a, b, room, turn = {} }) {
  const { F, db } = await load();
  // TURN が無い部屋では、前の部屋の設定を消す(merge で残って、b が古い設定でつなぎに行かないように)
  const data = { a, b, room, at: Date.now(), waiting: F.deleteField(), turnApp: F.deleteField(), turnKey: F.deleteField(), ...turnFields(turn) };
  await F.setDoc(matchRef(F, db, code, mid), data, { merge: true });
}
// a の部屋を閉じたら消す(今の部屋がまだ自分のものなら)。古い部屋に b が入りに行かないように
export async function clearMatchRoom(code, mid, room) {
  const { F, db } = await load();
  const ref = matchRef(F, db, code, mid);
  await F.runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!s.exists() || s.data().room !== room) return;
    tx.update(ref, { room: F.deleteField(), turnApp: F.deleteField(), turnKey: F.deleteField(), at: Date.now() });
  });
}
// b が部屋を待っている印(on = false で消す)。a の画面に「相手が待っています」と出す
export async function setMatchWaiting(code, mid, { a, b }, on) {
  const { F, db } = await load();
  const ref = matchRef(F, db, code, mid);
  await F.runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!on) { if (s.exists() && 'waiting' in s.data()) tx.update(ref, { waiting: F.deleteField() }); return; }
    if (s.exists()) tx.update(ref, { waiting: Date.now() });
    else tx.set(ref, { a, b, waiting: Date.now(), at: Date.now() });
  });
}
// 結果は最初の1回だけ書く(後から届いた結果・不戦勝で書き換えない)。
// 書けたら true。もう記録されていたら、同じ決着(勝った人と不戦勝かどうかが同じ。相手や前の自分が書いた)なら true、違えば false
async function writeResult(code, mid, a, b, result) {
  const { F, db } = await load();
  const ref = matchRef(F, db, code, mid);
  return F.runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (s.exists() && s.data().result) return sameOutcome(s.data().result, result);
    const data = { a, b, result, at: Date.now() };
    if (s.exists()) tx.update(ref, { result, at: data.at });
    else tx.set(ref, data);
    return true;
  });
}
// 決着した試合の結果(a、または勝った b が書く)
export const setMatchResult = (code, mid, { a, b, result }) => writeResult(code, mid, a, b, result);
// 来ない人の試合を不戦勝にする(作った人か、その試合に出ていない参加者)
export const forfeit = (code, mid, { a, b, winner }) => writeResult(code, mid, a, b, { winner, forfeit: true });
export async function finishTour(code) {
  const { F, db } = await load();
  await F.updateDoc(tourRef(F, db, code), { state: 'done' });
}
