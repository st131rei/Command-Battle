import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memStorage } from './helpers.js';
import { readFileSync } from 'node:fs';
import { loginEmail, cleanLoginName, methodsOf, PASSWORD_MIN, authMessage, passwordProblem } from '../src/net/account.js';
import { decide, cloudDoc, createSyncer, loadSync, writeSync, SYNC_KEY, DEVICE_KEY, deviceId, SEND_DELAY_MS } from '../src/game/sync.js';
import { newSave, normalize, SAVE_VERSION } from '../src/game/save.js';

// セーブのクラウド化(2026-12-16 設計: docs/superpowers/specs/2026-12-16-cloud-save-design.md)

// ---- 名前 → ログイン用のメールアドレス ----
test('loginEmail: 名前をそろえてから sha256 の先頭 32 文字 + @command-battle.invalid', async () => {
  const e = await loginEmail('すがい');
  assert.match(e, /^[0-9a-f]{32}@command-battle\.invalid$/);
  // 表記ゆれ(前後の空白・全角/半角・大文字小文字・空白の連続)は同じ人
  assert.equal(await loginEmail('  すがい '), e);
  assert.equal(await loginEmail('Ｓｕｇａｉ'), await loginEmail('sugai'));
  assert.equal(await loginEmail('SUGAI'), await loginEmail('sugai'));
  assert.equal(await loginEmail('す が い'), await loginEmail('す　 が  い'));
  // 違う名前は違う ID
  assert.notEqual(await loginEmail('すがい'), await loginEmail('すがい2'));
  // 長い名前でも @ の前は 32 文字
  assert.match(await loginEmail('あ'.repeat(200)), /^[0-9a-f]{32}@/);
});

test('loginEmail: 既知の値(sha256("sugai") の先頭 32 文字)', async () => {
  // sha256("sugai") = 9f5... を Node の crypto で確かめる
  const { createHash } = await import('node:crypto');
  const want = createHash('sha256').update('sugai').digest('hex').slice(0, 32);
  assert.equal(await loginEmail('Sugai'), `${want}@command-battle.invalid`);
});

test('loginEmail: 空の名前は使えない', async () => {
  assert.equal(cleanLoginName('   '), '');
  await assert.rejects(() => loginEmail('  '));
  assert.equal(PASSWORD_MIN, 6);
});

test('methodsOf: ログイン方法の一覧(Google・名前+パスワード)', () => {
  assert.deepEqual(methodsOf(null), { google: false, password: false, any: false });
  assert.deepEqual(methodsOf({ providerData: [] }), { google: false, password: false, any: false });
  assert.deepEqual(methodsOf({ providerData: [{ providerId: 'google.com' }] }), { google: true, password: false, any: true });
  assert.deepEqual(methodsOf({ providerData: [{ providerId: 'password' }, { providerId: 'google.com' }] }), { google: true, password: true, any: true });
});

test('authMessage: Firebase のエラーを分かる言葉に(メール列挙保護で invalid-credential にまとめられる前提)', () => {
  assert.match(authMessage({ code: 'auth/email-already-in-use' }), /その名前はもう使われています/);
  assert.match(authMessage({ code: 'auth/credential-already-in-use' }), /その名前はもう使われています/);
  assert.match(authMessage({ code: 'auth/invalid-credential' }), /名前かパスワードが違います/);
  assert.match(authMessage({ code: 'auth/wrong-password' }), /名前かパスワードが違います/);
  assert.match(authMessage({ code: 'auth/user-not-found' }), /名前かパスワードが違います/);
  assert.match(authMessage({ code: 'auth/weak-password' }), /6文字以上/);
  assert.match(authMessage({ code: 'auth/network-request-failed' }), /通信できません/);
  assert.match(authMessage({ code: 'auth/operation-not-allowed' }), /まだ使えません/);
  assert.match(authMessage({ code: 'auth/too-many-requests' }), /しばらく/);
  assert.match(authMessage({ code: 'auth/requires-recent-login' }), /ログインし直して/);
  assert.match(authMessage({}), /うまくいきませんでした/);
});

// ---- 開いたときに、どちらのセーブを使うか(設計の表) ----
const DEV = 'dev-a', UID = 'u1';
const local = { ...newSave(), stones: 111 };
const cloudSave = { ...newSave(), stones: 999 };
const cloud = cloudDoc(cloudSave, 'dev-b', 1000);

test('decide: クラウドに無い → 端末のセーブを送る(最初のアップロード)', () => {
  const r = decide({ local, cloud: null, sync: null, session: null, device: DEV, uid: UID });
  assert.equal(r.action, 'upload');
  assert.equal(r.save, local);
});

test('decide: session がこの端末・同じ uid・送っていない変更がある(クラウドもこの端末が書いた) → 端末のセーブを送る', () => {
  const mine = cloudDoc(cloudSave, DEV, 1000);
  const r = decide({ local, cloud: mine, sync: { uid: UID, at: 1, dirty: true }, session: { device: DEV, at: 1 }, device: DEV, uid: UID });
  assert.equal(r.action, 'upload');
  assert.equal(r.save, local);
});

test('decide: それ以外はクラウドを採用する', () => {
  const cases = [
    { sync: { uid: UID, at: 1, dirty: false }, session: { device: DEV, at: 1 } },   // 変更なし
    { sync: { uid: UID, at: 1, dirty: true }, session: { device: 'dev-b', at: 2 } },   // ほかの端末で開かれた後(この端末の分は捨てる)
    { sync: { uid: 'other', at: 1, dirty: true }, session: { device: DEV, at: 1 } },   // 別のアカウントの変更
    { sync: { uid: UID, at: 1, dirty: true }, session: null },   // session が無い
  ];
  for (const c of cases) {
    const r = decide({ local: newSave(), cloud, device: DEV, uid: UID, ...c });
    assert.equal(r.action, 'adopt', JSON.stringify(c));
    assert.equal(r.save.stones, 999);
    assert.deepEqual(r.save, normalize(JSON.parse(cloud.data)));
  }
});

test('decide: クラウドを採用した後、送れないまま遊んだ端末を開き直したら、端末のセーブを送る(ほかの端末は開いていない。レビュー2)', () => {
  // クラウドを最後に書いたのはほかの端末(B)。この端末(A)は採用しただけで送れていない
  const r = decide({ local, cloud, sync: { uid: UID, at: 1, dirty: true }, session: { device: DEV, at: 1 }, device: DEV, uid: UID });
  assert.equal(r.action, 'upload');
  assert.equal(r.save, local);
});

test('decide: 一度も同期していない端末に育成があり、クラウドにもある → どちらを使うか選んでもらう(黙って消さない。レビュー)', () => {
  const grown = { ...newSave(), roster: { 'nakata-sr': { awaken: 0, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } } } };
  for (const sync of [null, { uid: 'other', at: 1, dirty: false }]) {
    const r = decide({ local: grown, cloud, sync, session: { device: 'dev-b', at: 1 }, device: DEV, uid: UID });
    assert.equal(r.action, 'choose');
    assert.equal(r.save, grown);
    assert.equal(r.cloud.stones, 999);
  }
  // 端末が初期状態(新しい端末)なら、選ばせずクラウドを使う
  assert.equal(decide({ local: newSave(), cloud, sync: null, session: null, device: DEV, uid: UID }).action, 'adopt');
});

test('decide: クラウドが新しい版のデータなら、読み込みも上書きもしない', () => {
  const newer = { ...cloud, v: SAVE_VERSION + 1 };
  assert.equal(decide({ local, cloud: newer, sync: null, session: null, device: DEV, uid: UID }).action, 'newer');
  const inside = { ...cloud, data: JSON.stringify({ ...cloudSave, v: SAVE_VERSION + 1 }) };
  assert.equal(decide({ local, cloud: inside, sync: null, session: null, device: DEV, uid: UID }).action, 'newer');
});

test('decide: クラウドのデータが壊れていたら、端末のセーブを送り直す', () => {
  const broken = { ...cloud, data: '{壊れた' };
  const r = decide({ local, cloud: broken, sync: null, session: null, device: DEV, uid: UID });
  assert.equal(r.action, 'upload');
  assert.equal(r.save, local);
});

// ---- クラウドに置く形(firestore.rules に合う) ----
test('cloudDoc: { data: JSON 文字列, v, at, device } の4つだけ。今のセーブは 200,000 文字に十分収まる', () => {
  const d = cloudDoc(local, DEV, 123);
  assert.deepEqual(Object.keys(d).sort(), ['at', 'data', 'device', 'v']);
  assert.equal(typeof d.data, 'string');
  assert.ok(Number.isInteger(d.v));
  assert.equal(d.at, 123);
  assert.equal(d.device, DEV);
  assert.deepEqual(normalize(JSON.parse(d.data)), normalize(local));
  assert.ok(d.data.length < 200000);
});

test('firestore.rules: private/session と private/save があり、save は今遊んでいる端末からだけ', () => {
  const r = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(r, /match \/private\/\{doc\}/);
  assert.match(r, /doc == 'session'/);
  assert.match(r, /doc == 'save'/);
  assert.match(r, /hasOnly\(\['data', 'v', 'at', 'device'\]\)/);
  assert.match(r, /private\/session\)\.data\.device/);
  // 時刻はサーバーの時計で(端末の時計がずれていても断られないように。レビュー)
  assert.match(r, /request\.resource\.data\.at == request\.time/);
  assert.ok(!r.includes('//'), 'コンソールがコメント行で読み取りに失敗するので、コメントは書かない');
});

// ---- 端末の記録 ----

test('deviceId: 初めてなら作って覚える。2回目は同じ', () => {
  const st = memStorage();
  const a = deviceId(st);
  assert.match(a, /^[0-9a-z]{20,40}$/);
  assert.equal(deviceId(st), a);
  assert.equal(st.getItem(DEVICE_KEY), a);
});

test('cb-sync: 読み書きできる。壊れていたら null', () => {
  const st = memStorage();
  assert.equal(loadSync(st), null);
  writeSync(st, { uid: UID, at: 5, dirty: true });
  assert.deepEqual(loadSync(st), { uid: UID, at: 5, dirty: true });
  st.setItem(SYNC_KEY, '{x');
  assert.equal(loadSync(st), null);
  st.setItem(SYNC_KEY, JSON.stringify({ uid: 3 }));
  assert.equal(loadSync(st), null);
});

// ---- 送るタイミング ----
function fakeTimers() {
  let t = 0, seq = 0; const jobs = new Map();
  return {
    now: () => t,
    setTimer: (fn, ms) => { const id = ++seq; jobs.set(id, { fn, at: t + ms }); return id; },
    clearTimer: id => jobs.delete(id),
    async advance(ms) {
      t += ms;
      for (const [id, j] of [...jobs]) if (j.at <= t) { jobs.delete(id); j.fn(); }
      await new Promise(r => setImmediate(r));
    },
    pending: () => jobs.size,
  };
}

test('送る: 最後の変更から 5 秒たったらまとめて1回', async () => {
  const ft = fakeTimers(); const sent = [];
  const s = createSyncer({ send: async () => { sent.push(ft.now()); }, ...ft });
  assert.equal(SEND_DELAY_MS, 5000);
  s.changed(); await ft.advance(3000);
  s.changed(); await ft.advance(3000);   // 最後の変更から 3 秒: まだ
  assert.equal(sent.length, 0);
  await ft.advance(2000);
  assert.deepEqual(sent, [8000]);
  assert.equal(s.dirty(), false);
});

test('送る: flush はすぐ送る(画面が隠れたとき・ガチャの後)。変更が無ければ送らない', async () => {
  const ft = fakeTimers(); let n = 0;
  const s = createSyncer({ send: async () => { n++; }, ...ft });
  await s.flush();
  assert.equal(n, 0);
  s.changed();
  await s.flush();
  assert.equal(n, 1);
  assert.equal(ft.pending(), 0);   // 待っていた分は取り消す
});

test('送る: 送っている間の変更は、終わったらすぐもう一度送る(5秒待たない。レビュー)', async () => {
  const ft = fakeTimers(); const releases = []; let n = 0;
  const s = createSyncer({ send: () => { n++; return new Promise(r => releases.push(r)); }, ...ft });
  s.changed();
  const p = s.flush();
  s.changed();   // 送っている最中の変更(ガチャを続けて引いた)
  const q = s.flush();   // 画面が隠れた
  releases[0](); await p; await new Promise(r => setImmediate(r));
  assert.equal(n, 2);   // 待たずに2回目
  releases[1](); await q; await new Promise(r => setImmediate(r));
  assert.equal(s.dirty(), false);
});

test('送る: 失敗したら変更ありのまま、少し待って自動で送り直す(レビュー)', async () => {
  const ft = fakeTimers(); let n = 0; let fail = true;
  const s = createSyncer({ send: async () => { n++; if (fail) throw new Error('x'); }, ...ft });
  s.changed();
  await s.flush().catch(() => {});
  assert.equal(s.dirty(), true);
  fail = false;
  await ft.advance(SEND_DELAY_MS);
  assert.equal(n, 2);
  assert.equal(s.dirty(), false);
});

test('送る: 失敗が続いたら、送り直す間を少しずつ空ける(圏外で書き込みを積み上げない。レビュー2)', async () => {
  const ft = fakeTimers(); let n = 0;
  const s = createSyncer({ send: async () => { n++; throw new Error('x'); }, ...ft });
  s.changed();
  await s.flush().catch(() => {});
  assert.equal(n, 1);
  await ft.advance(SEND_DELAY_MS);   // 1回目の送り直し(5秒)
  assert.equal(n, 2);
  await ft.advance(SEND_DELAY_MS);   // 2回目は 10 秒後なので、まだ
  assert.equal(n, 2);
  await ft.advance(SEND_DELAY_MS);
  assert.equal(n, 3);
  // いちばん長くても 5 分
  for (let i = 0; i < 20; i++) await ft.advance(5 * 60 * 1000);
  assert.ok(n <= 3 + 20 + 1);
});

test('送る: 送り直しを待っている間の変更で、送り直しを先に延ばさない(レビュー3)', async () => {
  const ft = fakeTimers(); let n = 0; let fail = true;
  const s = createSyncer({ send: async () => { n++; if (fail) throw new Error('x'); }, ...ft });
  s.changed(); await s.flush().catch(() => {});   // 失敗1(次は 5 秒後)
  await ft.advance(SEND_DELAY_MS); assert.equal(n, 2);   // 失敗2(次は 10 秒後)
  fail = false;
  await ft.advance(4000);
  s.changed();   // 遊んでいる: 送り直しの予約(あと 6 秒)を延ばさない
  await ft.advance(6000);
  assert.equal(n, 3);
  assert.equal(s.dirty(), false);
});

test('送る: 前の書き込みがまだ届いていない(pending)は失敗に数えず、kick で待たずに送る(レビュー3)', async () => {
  const ft = fakeTimers(); let n = 0; let pending = true;
  const s = createSyncer({ send: async () => { n++; if (pending) throw Object.assign(new Error('pending'), { code: 'pending' }); }, ...ft });
  for (let i = 0; i < 5; i++) { s.changed(); await s.flush().catch(() => {}); }
  pending = false;
  s.kick();   // 前の書き込みが届いた
  await new Promise(r => setImmediate(r));
  assert.equal(s.dirty(), false);
  // 失敗に数えていないので、次の変更はいつもどおり 5 秒後
  s.changed(); const before = n;
  await ft.advance(SEND_DELAY_MS);
  assert.equal(n, before + 1);
});

test('送る: stop したら、もう送らない(別の端末で開かれたとき)', async () => {
  const ft = fakeTimers(); let n = 0;
  const s = createSyncer({ send: async () => { n++; }, ...ft });
  s.changed();
  s.stop();
  await ft.advance(SEND_DELAY_MS);
  await s.flush();
  assert.equal(n, 0);
});

test('authMessage: 送れていない分があって切り替えをやめたとき(2026-12-18 レビュー)', () => {
  assert.match(authMessage({ code: 'unsynced' }), /まだ送れていない/);
});

test('createSyncer.settle: 送っている最中の分が届くまで待ち、失敗なら投げる(2026-12-18 レビュー)', async () => {
  let release, fail = false, n = 0;
  const s = createSyncer({ send: () => { n++; return new Promise((ok, ng) => { release = () => (fail ? ng(new Error('x')) : ok()); }); }, setTimer: () => 1, clearTimer: () => {} });
  s.changed(); const f = s.flush().catch(() => {});
  let done = false; const st = s.settle().then(() => { done = true; });
  await Promise.resolve(); assert.equal(done, false);   // 送っている最中は戻らない
  release(); await f; await st; assert.equal(done, true); assert.equal(n, 1);
  fail = true; s.changed(); const st2 = s.settle(); await Promise.resolve(); release();
  await assert.rejects(st2);
});

test('passwordProblem: 名前が空・パスワードが短い・2つが違う(link のときだけ)', () => {
  assert.equal(passwordProblem('  ', 'abcdef', 'abcdef', 'link'), '名前を入れてください');
  assert.equal(passwordProblem('なまえ', 'a'.repeat(PASSWORD_MIN - 1), '', 'login'), `パスワードは${PASSWORD_MIN}文字以上にしてください`);
  assert.equal(passwordProblem('なまえ', 'abcdef', 'abcdeg', 'link'), '2つのパスワードが違います');
  assert.equal(passwordProblem('なまえ', 'abcdef', 'abcdeg', 'login'), '');
  assert.equal(passwordProblem('なまえ', 'abcdef', 'abcdef', 'link'), '');
});
