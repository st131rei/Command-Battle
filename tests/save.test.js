import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, PULL_COST, START_STONES,
  newSave, newOwned, normalize, loadSave, writeSave, exportSave, importSave, addStones, ownedIds,
} from '../src/game/save.js';

const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

test('定数と初期データ', () => {
  assert.equal(SAVE_KEY, 'cb-save2');
  assert.equal(PULL_COST, 10);
  assert.equal(START_STONES, 1000);
  assert.deepEqual(newSave(), { v: 1, stones: 1000, candy: 0, drops: 0, roster: {}, teams: [], mpRefunded: true, defFocRefunded: true, awakenStones: {}, shards: 0, awakenRefunded: true, tourClaimed: [], profile: { name: '', icon: '', comment: '' }, playerExp: 0, records: { cpu: { win: 0, lose: 0, draw: 0 }, online: { win: 0, lose: 0, draw: 0 }, friendRt: { win: 0, lose: 0, draw: 0 }, friendTeam: { win: 0, lose: 0, draw: 0 } } });
});

test('normalize: 知らないキャラ・負の石・小数・文字列を直す', () => {
  const s = normalize({
    v: 1, stones: -5, candy: 2.5,
    roster: { 'nakata-sr': { awaken: 9, exp: -1 }, zz: { awaken: 1 }, toString: {}, 'ogata-ssr': { awaken: 2, exp: 30, affection: 150, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } } },
    teams: 'x', awakenRefunded: true, awakenStones: { 'nakata-sr': 2, x: -1, y: 1.5 }, shards: -3,
  });
  assert.equal(s.stones, 0);   // 壊れた石は 0(最初の石をもう一度もらえないように)
  assert.equal(s.candy, 2);   // 小数は切り捨て(0 にはしない。2026-12-27)
  assert.deepEqual(Object.keys(s.roster).sort(), ['nakata-sr', 'ogata-ssr', 'toString', 'zz']);   // 知らない id も消さない(新しい版のキャラかもしれない)
  assert.deepEqual(s.roster['nakata-sr'], { awaken: 5, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } });
  assert.deepEqual(s.roster['ogata-ssr'], { awaken: 2, exp: 30, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } });
  assert.deepEqual(s.roster.zz, { awaken: 1, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } });
  assert.deepEqual(s.teams, []);
  assert.deepEqual(s.awakenStones, { 'nakata-sr': 2 });
  assert.equal(s.shards, 0);
  assert.equal(normalize(null), null);
  assert.equal(normalize([]), null);
  assert.equal(normalize('x'), null);
});

test('normalize: 正しい値はそのまま', () => {
  const s = { v: 1, stones: 30, candy: 7, drops: 0, roster: { 'nakata-sr': { awaken: 1, exp: 100, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } } }, teams: [], mpRefunded: true, defFocRefunded: true, awakenStones: { 'nakata-sr': 3 }, shards: 40, awakenRefunded: true, tourClaimed: [], profile: { name: '', icon: '', comment: '' }, playerExp: 0, records: { cpu: { win: 0, lose: 0, draw: 0 }, online: { win: 0, lose: 0, draw: 0 }, friendRt: { win: 0, lose: 0, draw: 0 }, friendTeam: { win: 0, lose: 0, draw: 0 } } };
  assert.deepEqual(normalize(s), s);
});

test('防御と集中の強化時に全キャラの防御・集中だけを1度返し、振り直しは残す', () => {
  const points = { hp: 3, mp: 2, atk: 4, def: 2, spd: 1, foc: 3 };
  const own = { awaken: 2, exp: 5000, points };
  const old = { v: 1, mpRefunded: true, awakenRefunded: true, roster: { 'nakata-sr': own, 'ogata-sr': own } };
  const n = normalize(old);
  assert.equal(n.defFocRefunded, true);
  for (const id of Object.keys(old.roster)) {
    assert.deepEqual(n.roster[id], { ...own, points: { ...points, def: 0, foc: 0 } });
  }
  assert.deepEqual(normalize(n), n);
  n.roster['nakata-sr'].points = { ...points };
  assert.deepEqual(normalize(n).roster['nakata-sr'].points, points);
});

test('MP を半分にしたとき(2026-12-14): MP に振ったポイントだけ1度返す。他のポイント・Lv・覚醒はそのまま', () => {
  const own = { awaken: 2, exp: 5000, points: { hp: 3, mp: 7, atk: 4, def: 0, spd: 0, foc: 1 } };
  const old = { v: 1, stones: 30, candy: 7, roster: { 'nakata-sr': own }, teams: [], defFocRefunded: true, awakenRefunded: true };
  const n = normalize(old);
  assert.deepEqual(n.roster['nakata-sr'], { ...own, points: { ...own.points, mp: 0 } });
  assert.equal(n.mpRefunded, true);
  // 返したあとで振り直した MP は、次に読み込んでも消えない
  const again = { ...n, roster: { 'nakata-sr': { ...n.roster['nakata-sr'], points: { ...n.roster['nakata-sr'].points, mp: 5 } } } };
  assert.equal(normalize(again).roster['nakata-sr'].points.mp, 5);
});

test('loadSave: 保存領域が無い・壊れている・例外でも初期データ', () => {
  assert.deepEqual(loadSave(null), newSave());
  const st = mem(); st.setItem(SAVE_KEY, '{oops');
  assert.deepEqual(loadSave(st), newSave());
  assert.deepEqual(loadSave({ getItem() { throw new Error('denied'); } }), newSave());
  assert.deepEqual(loadSave(mem()), newSave());
});

test('writeSave → loadSave の往復、書けないときは false', () => {
  const st = mem();
  const s = { ...newSave(), stones: 40, candy: 3, roster: { 'yamaguchi-ssr': { awaken: 0, exp: 0, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } } } };
  assert.equal(writeSave(st, s), true);
  assert.deepEqual(loadSave(st), s);
  assert.equal(writeSave({ setItem() { throw new Error('full'); } }, s), false);
  assert.equal(writeSave(null, s), false);
});

test('書き出し → 読み込みの往復', () => {
  const s = { ...newSave(), stones: 70, candy: 12, roster: { 'nakata-ssr': { awaken: 3, exp: 300, points: { hp: 0, mp: 0, atk: 0, def: 0, spd: 0, foc: 0 } } } };
  const text = exportSave(s);
  assert.ok(text.startsWith('CB1:'));
  assert.deepEqual(importSave(text), { ok: true, save: s });
  assert.deepEqual(importSave('  ' + text + '\n'), { ok: true, save: s });
});

test('読み込み: 壊れたテキストは ok:false', () => {
  const good = exportSave(newSave());
  for (const bad of ['', 'hello', 'CB1:', 'CB1:@@@@', 'CB1:' + Buffer.from('not json').toString('base64'), 'CB1:' + Buffer.from('[1,2]').toString('base64'), good.slice(0, good.length - 6)]) {
    const r = importSave(bad);
    assert.equal(r.ok, false, bad);
    assert.equal(typeof r.error, 'string');
  }
  assert.equal(importSave(null).ok, false);
});

test('addStones', () => {
  const s = newSave();
  const t = addStones(s, 100);
  assert.equal(t.stones, 1100);
  assert.equal(s.stones, 1000);
});

test('新しい版で足された項目を消さない', () => {
  const raw = { v: 1, stones: 5, candy: 1, roster: { 'nakata-sr': { awaken: 1, exp: 0, affection: 90, level: 12, points: { atk: 3 } } }, teams: [], trainings: 7 };
  const s = normalize(raw);
  assert.equal(s.roster['nakata-sr'].level, 12);
  assert.deepEqual(s.roster['nakata-sr'].points, { hp: 0, mp: 0, atk: 3, def: 0, spd: 0, foc: 0 });
  assert.equal(s.trainings, 7);
  assert.equal('affection' in s.roster['nakata-sr'], false);   // 愛情度は廃止したので捨てる
});

test('__proto__ の id は無視し、プロトタイプを汚さない', () => {
  const s = normalize(JSON.parse('{"v":1,"roster":{"__proto__":{"awaken":1},"nakata-sr":{}}}'));
  assert.deepEqual(Object.keys(s.roster), ['nakata-sr']);
  assert.equal(({}).awaken, undefined);
});

test('新しい版の保存データは古い版で上書きしない', () => {
  const st = mem();
  st.setItem(SAVE_KEY, JSON.stringify({ v: 2, stones: 50, candy: 0, roster: {}, teams: [] }));
  const s = loadSave(st);
  assert.equal(s.v, 2);
  assert.equal(writeSave(st, { ...s, stones: 0 }), false);
  assert.equal(JSON.parse(st.m[SAVE_KEY]).stones, 50);
});

test('ownedIds: 今の版が知っているキャラだけ', () => {
  const s = normalize({ v: 1, roster: { zz: {}, 'nakata-sr': {} } });
  assert.deepEqual(ownedIds(s), ['nakata-sr']);
});

test('セーブのキーは cb-save2(2026-12-13 に仮キャラのデータを消した)', () => {
  assert.equal(SAVE_KEY, 'cb-save2');
});

test('仮キャラ(hidden)は読み込んだセーブから消える(古いエクスポート対策)', async () => {
  const { normalize } = await import('../src/game/save.js');
  const s = normalize({ ...newSave(), roster: { 'p1-sr': newOwned(), 'nakata-sr': newOwned() } });
  assert.ok(!('p1-sr' in s.roster));
  assert.ok('nakata-sr' in s.roster);
});

test('見直し: 読めないセーブは上書きする前に別の場所へ残す・石が無い新しいデータだけ最初の石', () => {
  const m = new Map([[SAVE_KEY, '{壊れた']]);
  const st = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  loadSave(st);
  assert.equal(m.get(SAVE_KEY + '-broken'), '{壊れた');
  assert.equal(normalize({ v: 1, roster: {} }).stones, START_STONES);
});

test('normalize: 持ち物の数が小数なら切り捨て。NaN・負・数でないものは 0', () => {
  const s = normalize({ v: 1, stones: 1234.5, candy: 99.9, drops: 2.1, shards: 0.5, tickets: { someday: 1.7, ssr: '3' }, roster: {} });
  assert.equal(s.stones, 1234);
  assert.equal(s.candy, 99);
  assert.equal(s.drops, 2);
  assert.equal(s.shards, 0);
  assert.deepEqual(s.tickets, { someday: 1, ssr: 0 });
  for (const bad of [NaN, -1, -0.5, '100', null, Infinity]) assert.equal(normalize({ v: 1, stones: bad, roster: {} }).stones, 0, String(bad));
  assert.equal(normalize({ v: 1, stones: 1e300, roster: {} }).stones, Number.MAX_SAFE_INTEGER);
  assert.deepEqual(normalize({ v: 1, roster: {}, boxGifts: [{ id: 'g', title: 't', items: { stones: 10.9 } }] }).boxGifts[0].items.stones, 10);
});
