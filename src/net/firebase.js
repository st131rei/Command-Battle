// Firebase(匿名ログイン + 任意の Google 連携 + Firestore)のアダプタ。2026-12-14
// SDK は Google の配布サーバーから、使うときに初めて読み込む(フレンド機能を使わない人には読み込まない)
// 設定の値はブラウザに公開する前提のもの。データはサーバーのルール(firestore.rules)で守る
const V = '12.12.0';
const SDK = name => `https://www.gstatic.com/firebasejs/${V}/firebase-${name}.js`;
const CONFIG = {
  apiKey: 'AIzaSyCm-sTahGKLh0ITEmNRkd1sd5DVDNUgkWA',
  authDomain: 'ursula-fight.firebaseapp.com',
  projectId: 'ursula-fight',
  storageBucket: 'ursula-fight.firebasestorage.app',
  messagingSenderId: '798688555167',
  appId: '1:798688555167:web:e787f2d754b27ec3c832aa',
};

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

// Google と連携する。すでに別の端末で連携済みの Google なら、そのアカウントに切り替える(switched: true)
export async function linkGoogle() {
  const { A, auth } = await load();
  const provider = new A.GoogleAuthProvider();
  try {
    await A.linkWithPopup(auth.currentUser, provider);
    return { uid: auth.currentUser.uid, switched: false };
  } catch (e) {
    if (e?.code !== 'auth/credential-already-in-use') throw e;
    const cred = A.GoogleAuthProvider.credentialFromError(e);
    if (!cred) throw e;
    await A.signInWithCredential(auth, cred);
    return { uid: auth.currentUser.uid, switched: true };
  }
}

// ---- プロフィール ----
export async function getProfile(uid) {
  const { F, db } = await load();
  const s = await F.getDoc(F.doc(db, 'users', uid));
  return s.exists() ? s.data() : null;
}
export async function saveProfile(data) {
  const { F, db, uid } = await me();
  await F.setDoc(F.doc(db, 'users', uid), data, { merge: true });
}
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
export async function addFriend(fid) {
  const { F, db, uid } = await me();
  const b = F.writeBatch(db);
  const at = Date.now();
  b.set(F.doc(db, 'users', uid, 'friends', fid), { at });
  b.set(F.doc(db, 'users', fid, 'friends', uid), { at });
  await b.commit();
}
export async function removeFriend(fid) {
  const { F, db, uid } = await me();
  const b = F.writeBatch(db);
  b.delete(F.doc(db, 'users', uid, 'friends', fid));
  b.delete(F.doc(db, 'users', fid, 'friends', uid));
  await b.commit();
}
export async function friendIds() {
  const { F, db, uid } = await me();
  const s = await F.getDocs(F.collection(db, 'users', uid, 'friends'));
  return s.docs.map(d => d.id);
}

// ---- 勝敗 ----
export async function results(pair) {
  const { F, db } = await load();
  const s = await F.getDocs(F.collection(db, 'pairs', pair, 'results'));
  return s.docs.map(d => d.data());
}
export async function addResult(pair, { mode, winner }) {
  const { F, db, uid } = await me();
  await F.addDoc(F.collection(db, 'pairs', pair, 'results'), { mode, winner, by: uid, at: Date.now() });
}

// ---- 対戦の申し込み ----
export async function sendInvite({ to, fromName, room }) {
  const { F, db, uid } = await me();
  const r = await F.addDoc(F.collection(db, 'invites'), { from: uid, to, fromName, room, at: Date.now(), state: 'wait' });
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
    s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), () => {});
}
// 送った申し込み1件を見張る(受けた・断った)
export async function watchInvite(id, cb) {
  const { F, db } = await load();
  return F.onSnapshot(F.doc(db, 'invites', id), s => cb(s.exists() ? s.data() : null), () => {});
}
