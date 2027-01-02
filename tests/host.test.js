import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHost, onGuest, onHostCommands, onHostReady, onTick, hostRemaining, READY_CAP_MS, hostPick, hostDrop } from '../src/net/host.js';
import { PROTOCOL } from '../src/net/protocol.js';
import { TURN_MS } from '../src/battle/session.js';
import { makeRng } from '../src/battle/rng.js';
import { CHARACTERS } from '../src/data/characters.js';

const fighter = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
const hostTeam = ['kinpara-ssr', 'ogata-sr', 'yamaguchi-ssr'].map(fighter);
const guestTeam = ['sugai-ssr', 'yamaguchi-sr', 'nakata-sr'].map(fighter);
const hello = { t: 'hello', v: PROTOCOL, team: guestTeam };

function started(now = 0) {
  return onGuest(createHost(hostTeam, makeRng(1)), hello, now).match;
}
// 1ターン目を両者の cmd で解決したところ
function afterTurn1(now = 1000) {
  let m = started();
  m = onHostCommands(m, {}, now).match;
  return onGuest(m, { t: 'cmd', turn: 1, commands: {} }, now);
}

test('hello で start と timer を送り、A=ホスト編成・B=ゲスト編成', () => {
  const r = onGuest(createHost(hostTeam, makeRng(1)), hello, 0);
  assert.equal(r.match.phase, 'battle');
  assert.deepEqual(r.out.map(m => m.t), ['start', 'timer']);
  const st = r.out[0].state;
  assert.deepEqual(st.units.map(u => u.charId), ['kinpara-ssr', 'ogata-sr', 'yamaguchi-ssr', 'sugai-ssr', 'yamaguchi-sr', 'nakata-sr']);
  assert.deepEqual(r.out[1], { t: 'timer', turn: 1, ms: TURN_MS });
  assert.equal(r.result, null);
});

test('バージョン違いの hello は error、battle 中の hello は無視', () => {
  const r = onGuest(createHost(hostTeam, makeRng(1)), { ...hello, v: PROTOCOL + 1 }, 0);
  assert.equal(r.match.phase, 'lobby');
  assert.deepEqual(r.out, [{ t: 'error', reason: 'version' }]);
  const m = started();
  const again = onGuest(m, hello, 5);
  assert.equal(again.match, m);
  assert.deepEqual(again.out, []);
});

test('両者の cmd がそろうと result を送り、ホストの画面用にも返す', () => {
  let m = started();
  const a = onHostCommands(m, {}, 1000);
  assert.equal(a.result, null);
  assert.deepEqual(a.out, []);
  const r = onGuest(a.match, { t: 'cmd', turn: 1, commands: {} }, 1000);
  assert.ok(r.result);
  assert.equal(r.out.length, 1);
  assert.equal(r.out[0].t, 'result');
  assert.equal(r.out[0].turn, 1);
  assert.equal(r.out[0].result, r.result);
  assert.equal(r.result.state.turn, 2);
});

test('ゲストのコマンドは B の unit にだけ効く', () => {
  let m = started();
  m = onHostCommands(m, { A0: { skill: 0, target: 'B0' } }, 1000).match;
  // ゲストが A0 の行動を書き換えようとしても無視される
  const r = onGuest(m, { t: 'cmd', turn: 1, commands: { A0: { skill: 2, target: null }, B0: { skill: 1, target: null } } }, 1000);
  const acts = r.result.events.filter(e => e.type === 'action');
  assert.equal(acts.find(e => e.actor === 'A0').skillIndex, 0);
  assert.equal(acts.find(e => e.actor === 'B0').skillIndex, 1);
});

test('前のターン番号の cmd / draft / ready は無視', () => {
  const { match } = afterTurn1();
  const stale = [
    { t: 'cmd', turn: 1, commands: {} },
    { t: 'draft', turn: 1, commands: { B0: { skill: 1, target: null } } },
    { t: 'ready', turn: 1 },
  ];
  for (const msg of stale) {
    const r = onGuest(match, msg, 2000);
    assert.equal(r.match.session.submitted.B, null);
    assert.equal(r.match.draftB, null);
    assert.equal(r.match.ready.B, false);
    assert.deepEqual(r.out, []);
  }
});

test('結果の後はタイマー待ち。ready が両方そろうと timer を送る', () => {
  const { match } = afterTurn1(1000);
  assert.equal(match.session.deadline, Infinity);
  assert.equal(hostRemaining(match, 50000), TURN_MS);
  const a = onHostReady(match, 3000);
  assert.deepEqual(a.out, []);
  const b = onGuest(a.match, { t: 'ready', turn: 2 }, 4000);
  assert.deepEqual(b.out, [{ t: 'timer', turn: 2, ms: TURN_MS }]);
  assert.equal(b.match.session.deadline, 4000 + TURN_MS);
  assert.equal(hostRemaining(b.match, 5000), TURN_MS - 1000);
});

test('ゲストが先に ready でも、ホストの ready で timer', () => {
  const { match } = afterTurn1(1000);
  const a = onGuest(match, { t: 'ready', turn: 2 }, 2000);
  assert.deepEqual(a.out, []);
  assert.deepEqual(onHostReady(a.match, 2500).out, [{ t: 'timer', turn: 2, ms: TURN_MS }]);
});

test('結果から 30 秒経てば ready がそろわなくても timer を送る', () => {
  const { match } = afterTurn1(1000);
  const m = onHostReady(match, 2000).match;
  assert.deepEqual(onTick(m, 1000 + READY_CAP_MS - 1, {}).out, []);
  const r = onTick(m, 1000 + READY_CAP_MS, {});
  assert.deepEqual(r.out, [{ t: 'timer', turn: 2, ms: TURN_MS }]);
  assert.equal(r.result, null);
  assert.equal(READY_CAP_MS, 30000);
});

test('前のターンの再生が終わった通知(ホスト)は、次のターンの ready にしない', () => {
  // ターン1の結果 → 30秒で timer → ターン2の結果、と進んだ後に、ターン1の再生の完了が遅れて届く
  const { match } = afterTurn1(1000);
  const staleTurn = match.session.turn;
  let m = onTick(match, 1000 + READY_CAP_MS, {}).match;
  m = onHostCommands(m, {}, 40000).match;
  m = onGuest(m, { t: 'cmd', turn: m.session.turn, commands: {} }, 40000).match;
  assert.notEqual(m.session.turn, staleTurn);
  const r = onHostReady(m, 41000, staleTurn);
  assert.equal(r.match.ready.A, false);
  assert.deepEqual(r.out, []);
  // 今のターンの番号なら ready になる
  assert.equal(onHostReady(m, 41000, m.session.turn).match.ready.A, true);
});

test('時間切れ: ゲストの下書きとホストの選びかけが使われる', () => {
  let m = started(0);
  m = onGuest(m, { t: 'draft', turn: 1, commands: { B0: { skill: 1, target: null } } }, 100).match;
  const r = onTick(m, TURN_MS, { A0: { skill: 2, target: 'B1' }   /* MP 10 の技(開始時の MP は最大の半分) */ });
  assert.ok(r.result);
  const acts = r.result.events.filter(e => e.type === 'action');
  assert.equal(acts.find(e => e.actor === 'B0').skillIndex, 1);
  assert.equal(acts.find(e => e.actor === 'A0').skillIndex, 2);
  assert.equal(r.out[0].t, 'result');
});

test('締切前の onTick は何もしない', () => {
  const m = started(0);
  const r = onTick(m, TURN_MS - 1, {});
  assert.equal(r.match, m);
  assert.deepEqual(r.out, []);
});

test('決着後の cmd は無視', () => {
  let m = started(0);
  // ゲストの3人を倒した状態にして 1 ターン回す
  m = { ...m, session: { ...m.session, state: structuredClone(m.session.state) } };
  for (const u of m.session.state.units.filter(u => u.side === 'B')) u.hp = 1;
  m = onHostCommands(m, { A0: { skill: 1, target: null } }, 10).match;
  const r = onGuest(m, { t: 'cmd', turn: 1, commands: {} }, 10);
  if (r.match.phase === 'over') {
    const after = onGuest(r.match, { t: 'cmd', turn: r.match.session.turn, commands: {} }, 20);
    assert.equal(after.match, r.match);
    assert.deepEqual(after.out, []);
    assert.deepEqual(onTick(r.match, 10 ** 9, {}).out, []);
  } else assert.fail('決着していない');
});

test('不正なメッセージは無視', () => {
  const m = started();
  for (const bad of [{ t: 'cmd', turn: '1', commands: {} }, null, { t: 'zzz' }, 'hello']) {
    const r = onGuest(m, bad, 5);
    assert.equal(r.match, m);
    assert.deepEqual(r.out, []);
  }
});

test('知らないキャラや壊れた能力値の hello は error を返し lobby のまま', () => {
  const bads = [
    [fighter('nakata-sr'), fighter('nakata-sr'), { charId: 'zz', stats: { ...CHARACTERS['nakata-sr'].base } }],
    [fighter('nakata-sr'), fighter('nakata-sr'), { charId: 'toString', stats: { ...CHARACTERS['nakata-sr'].base } }],
    [fighter('nakata-sr'), fighter('nakata-sr'), { charId: 'ogata-sr', stats: {} }],
    [fighter('nakata-sr'), fighter('nakata-sr'), { charId: 'ogata-sr', stats: { ...CHARACTERS['ogata-sr'].base, hp: 'x' } }],
  ];
  for (const team of bads) {
    const r = onGuest(createHost(hostTeam, makeRng(1)), { t: 'hello', v: PROTOCOL, team }, 0);
    assert.equal(r.match.phase, 'lobby');
    assert.deepEqual(r.out, [{ t: 'error', reason: 'team' }]);
  }
});

test('hello: 仮キャラ(hidden)を含むチームは team エラー', async () => {
  const { knownFighter } = await import('../src/net/host.js');
  const { CHARACTERS } = await import('../src/data/characters.js');
  assert.equal(knownFighter({ charId: 'p1-sr', stats: { ...CHARACTERS['p1-sr'].base } }), false);
  assert.equal(knownFighter({ charId: 'nakata-sr', stats: { ...CHARACTERS['nakata-sr'].base } }), true);
});

test('深層設定の違いと深層なしへの効果の持ち込みを拒否し、旧版には version を返す', () => {
  const join = (deep, msg) => onGuest(createHost(hostTeam, makeRng(1), { deep }), { ...hello, ...msg }, 0).out[0].reason;
  assert.equal(join(true, { v: 10 }), 'version');
  assert.equal(join(true, { deep: false }), 'team');
  assert.equal(join(false, { deep: true }), 'team');
  assert.equal(join(false, { deep: false, team: guestTeam.map(f => ({ ...f, deep: { crit: 0.03 } })) }), 'team');
});

test('深層ありでは理論値と特別な2マスで作れる効果まで許可する', async () => {
  const { maxStatsWithDeep } = await import('../src/game/growth.js');
  const stats = maxStatsWithDeep(guestTeam[0].charId);
  const join = (deep, hp = stats.hp) => {
    const team = [{ ...guestTeam[0], stats: { ...stats, hp }, deep }, ...guestTeam.slice(1)];
    return onGuest(createHost(hostTeam, makeRng(1), { deep: true }), { ...hello, deep: true, team }, 0).out[0];
  };
  assert.equal(join({ crit: 0.16 }).t, 'start');
  assert.equal(join(undefined, stats.hp + 1).t, 'start');   // 丸めの分 +1 まで許す
  assert.equal(join(undefined, stats.hp + 2).reason, 'team');
  for (const effects of [{ unknown: 0.03 }, { crit: 1 }, { crit: 0.16, dmgUp: 0.03 }, { gauge: '0.1' }, null]) {
    assert.equal(join(effects).reason, 'team');
  }
});

// 大会モード(2027-01-02): ゲストは選んだ3体の id だけを信じ、ホストが強さを作り直す
test('大会: hello.tour.ids から tourFighter で作り直し、送られた強さは使わない', async () => {
  const { tourFighter } = await import('../src/game/tournament.js');
  const { createGuest, guestHello } = await import('../src/net/guest.js');
  const ids = ['sugai-ssr', 'kinpara-ssr', 'nakata-sr'];
  const hostT = ['yamaguchi-ssr', 'ogata-ssr', 'ogata-sr'].map(tourFighter);
  // 送られた team は強さを盛っていても無視する
  const fat = ids.map(id => ({ charId: id, stats: { hp: 99999, mp: 999, atk: 9999, def: 9999, spd: 9999, foc: 9999 } }));
  const guest = createGuest(fat, { tour: { code: 'ABC123', mid: 'g0-x-y', ids } });
  const msg = guestHello(guest);
  assert.deepEqual(msg.tour, { code: 'ABC123', mid: 'g0-x-y', ids });
  assert.equal(msg.deep, false);
  const r = onGuest(createHost(hostT, makeRng(1), { tour: { used: [] } }), msg, 0);
  const withManager = guestHello(createGuest(fat, { tour: msg.tour, manager: 'hozumi' }));
  const managed = onGuest(createHost(hostT, makeRng(1), { tour: { used: [] }, manager: 'kamata' }), withManager, 0);
  assert.equal(managed.match.session.state.managers.A.id, 'kamata');
  assert.equal(managed.match.session.state.managers.B.id, 'hozumi');
  assert.deepEqual(r.out.map(m => m.t), ['start', 'timer']);
  const st = r.out[0].state;
  assert.deepEqual(st.units.map(u => u.charId), ['yamaguchi-ssr', 'ogata-ssr', 'ogata-sr', ...ids]);
  const guestUnits = st.units.slice(3);
  ids.forEach((id, i) => assert.deepEqual(guestUnits[i].stats, tourFighter(id).stats));
});

test('大会: 使用済み・重複・知らないキャラは tour-team、大会とふだんの部屋・別の試合の行き違いは room', async () => {
  const { tourFighter } = await import('../src/game/tournament.js');
  const { createGuest, guestHello } = await import('../src/net/guest.js');
  const hostT = ['yamaguchi-ssr', 'ogata-ssr', 'ogata-sr'].map(tourFighter);
  const join = (ids, used = [], hostTour = { used }) => {
    const team = (Array.isArray(ids) && ids.length === 3 && ids.every(id => CHARACTERS[id]) ? ids : ['sugai-ssr', 'kinpara-ssr', 'nakata-sr']).map(fighter);
    const msg = guestHello(createGuest(team, { tour: { code: 'C', mid: 'm', ids } }));
    return onGuest(createHost(hostT, makeRng(1), { tour: hostTour }), msg, 0).out[0];
  };
  assert.equal(join(['sugai-ssr', 'kinpara-ssr', 'nakata-sr']).t, 'start');
  assert.equal(join(['sugai-ssr', 'kinpara-ssr', 'nakata-sr'], ['nakata-sr']).reason, 'tour-team');
  assert.equal(join(['sugai-ssr', 'kinpara-ssr', 'yamaguchi-ssr']).t, 'start');   // SSR3体でもよい(2027-01-03)
  assert.equal(join(['sugai-ssr', 'kinpara-ssr', 'p1-sr']).reason, 'tour-team');
  assert.equal(join(['sugai-ssr', 'sugai-ssr', 'nakata-sr']).reason, 'tour-team');
  // ホストが大会なのに、ゲストの hello に tour が無い
  assert.deepEqual(onGuest(createHost(hostT, makeRng(1), { tour: { used: [] } }), hello, 0).out, [{ t: 'error', reason: 'room' }]);
  // ホストが大会でないのに、ゲストの hello に tour がある
  const msg = guestHello(createGuest(guestTeam, { tour: { code: 'C', mid: 'm', ids: ['sugai-ssr', 'kinpara-ssr', 'nakata-sr'] } }));
  assert.deepEqual(onGuest(createHost(hostTeam, makeRng(1)), msg, 0).out, [{ t: 'error', reason: 'room' }]);
  // 大会でも深層ありは受けない
  const deepMsg = { ...guestHello(createGuest(guestTeam, { tour: { code: 'C', mid: 'm', ids: ['sugai-ssr', 'kinpara-ssr', 'nakata-sr'] } })), deep: true };
  assert.equal(onGuest(createHost(hostT, makeRng(1), { tour: { used: [] } }), deepMsg, 0).out[0].reason, 'team');
  // 試合(mid)が決まっているホストには、違う試合の hello は入れない
  assert.equal(join(['sugai-ssr', 'kinpara-ssr', 'nakata-sr'], [], { used: [], mid: 'm' }).t, 'start');
  assert.equal(join(['sugai-ssr', 'kinpara-ssr', 'nakata-sr'], [], { used: [], mid: 'other' }).reason, 'room');
});

test('大会: 形のおかしな hello.tour は受け取らない', async () => {
  const { validMessage } = await import('../src/net/protocol.js');
  const ids = ['sugai-ssr', 'kinpara-ssr', 'nakata-sr'];
  assert.ok(validMessage({ ...hello, tour: { code: 'C', mid: 'm', ids } }));
  for (const tour of [null, 'x', [], { code: 'C', mid: 'm', ids: ids.slice(0, 2) }, { code: 'C', mid: 'm', ids: [1, 2, 3] }, { code: 1, mid: 'm', ids }, { code: 'C', ids }]) {
    assert.equal(validMessage({ ...hello, tour }), false, JSON.stringify(tour));
  }
  // 大会でない guestHello には tour が付かない(今までと同じ形)
  const { createGuest, guestHello } = await import('../src/net/guest.js');
  assert.equal('tour' in guestHello(createGuest(guestTeam)), false);
});

test('つながった後に選ぶ: ホストが選ぶ前に届いた hello は wait を返して待ち、決めたら始まる', () => {
  let r = onGuest(createHost(null, makeRng(1)), hello, 0);
  assert.deepEqual(r.out, [{ t: 'wait' }]);
  assert.equal(r.match.phase, 'lobby');
  r = hostPick(r.match, hostTeam, 10);
  assert.equal(r.match.phase, 'battle');
  assert.equal(r.out[0].t, 'start');
  assert.equal(r.out[0].state.units.filter(u => u.side === 'A').map(u => u.charId).join(), hostTeam.map(f => f.charId).join());
});

test('つながった後に選ぶ: ホストが先に決めれば、hello ですぐ始まる。始まる前に抜けたら届いたチームは捨てる', () => {
  let r = hostPick(createHost(null, makeRng(1)), hostTeam, 0);
  assert.deepEqual(r.out, []);
  assert.equal(onGuest(r.match, hello, 0).out[0].t, 'start');
  const waiting = onGuest(createHost(null, makeRng(1)), hello, 0).match;
  const dropped = hostDrop(waiting);
  assert.equal(dropped.guestTeam, null);
  assert.deepEqual(hostPick(dropped, hostTeam, 0).out, []);
});

test('知らない監督は無視し、後からホストが選んでもゲストの監督を保持', () => {
  const host = createHost(null, makeRng(1), { manager: 'constructor' });
  const wait = onGuest(host, { ...hello, manager: 'fukase' }, 0).match;
  assert.deepEqual(hostPick(wait, hostTeam, 1).match.session.state.managers, { B: { id: 'fukase', left: 2 } });
  const unknown = onGuest(createHost(hostTeam, makeRng(1)), { ...hello, manager: 'constructor' }, 0);
  assert.equal(unknown.match.session.state.managers, undefined);
});

test('確定と時間切れの両方で自分の監督だけ使える', () => {
  for (const t of ['cmd', 'draft']) {
    const host = createHost(hostTeam, makeRng(1), { manager: 'fukase' });
    let m = onGuest(host, { ...hello, manager: 'kamata' }, 0).match;
    for (const commands of [{ MA: {} }, { MB: {} }]) {
      const received = onGuest(m, { t, turn: 1, commands }, 1).match;
      const r = t === 'cmd' ? onHostCommands(received, {}, 2) : onTick(received, TURN_MS + 1, {});
      const { A, B } = r.match.session.state.managers;
      assert.equal(A.left, 2);
      assert.equal(B.left, commands.MB ? 1 : 2);
    }
    m = onHostCommands(m, { MA: {}, MB: {} }, 1).match;
    const r = onGuest(m, { t: 'cmd', turn: 1, commands: {} }, 2);
    assert.equal(r.match.session.state.managers.A.left, 1);
    assert.equal(r.match.session.state.managers.B.left, 2);
  }
});

test('ゲストが3回目の監督スキルを送っても発動しない', () => {
  let m = onGuest(createHost(hostTeam, makeRng(1)), { ...hello, manager: 'fukase' }, 0).match;
  for (let turn = 1; turn <= 3; turn++) {
    m = onHostCommands(m, {}, turn * 10).match;
    const r = onGuest(m, { t: 'cmd', turn, commands: { MB: {} } }, turn * 10 + 1);
    assert.equal(r.result.events.filter(e => e.type === 'manager').length, turn <= 2 ? 1 : 0);
    assert.equal(r.match.session.state.managers.B.left, Math.max(0, 2 - turn));
    m = onHostReady(r.match, turn * 10 + 2).match;
    m = onGuest(m, { t: 'ready', turn: m.session.turn }, turn * 10 + 3).match;
  }
});
