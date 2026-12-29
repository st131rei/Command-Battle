import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battle } from './helpers.js';
import { stateLines, allenStats, applyParcelBeat } from '../src/ui/battle-detail.js';
import { statLines } from '../src/ui/describe.js';

const first = s => s.units[0];

test('詳細の状態: 何もなければ空、倒れていれば戦闘不能', () => {
  const s = battle();
  assert.deepEqual(stateLines(first(s)), []);
  first(s).alive = false;
  assert.deepEqual(stateLines(first(s)), ['戦闘不能']);
});

test('詳細の状態: 継続ダメージ・強化・回復無効・マーキング・構え', () => {
  const s = battle(), u = first(s);
  u.dots = [{ kind: 'poison', turns: 2, dmg: 30 }];
  u.mods = [{ stat: 'atk', mult: 1.3, turns: 3 }, { stat: 'gauge', mult: 2, turns: 1 }];
  u.healBlock = 2;
  u.marks = [{ turns: 4 }, { turns: 2 }, { keep: true }];
  u.guarding = true;
  const lines = stateLines(u);
  assert.match(lines[0], /あと2ターン\(ターンの終わりに 30 ダメージ\)/);
  assert.equal(lines[1], '攻撃×1.3 あと3ターン');
  assert.equal(lines[2], '必殺ゲージの上昇量×2 あと1ターン');
  assert.ok(lines.includes('回復無効 あと2ターン'));
  assert.ok(lines.includes('マーキング ×2 あと4ターン'));
  assert.ok(lines.includes('残り香 ×1'));
  assert.ok(lines.includes('かばう構え(このターン)'));
});

test('詳細のアレン: まての数だけ攻撃が上がる', () => {
  const s = battle([{ charId: 'matsumura-ssr-dog' }]), u = first(s);
  const base = allenStats(u);
  assert.equal(base.mult, 1);
  assert.deepEqual(base.states, ['まて 0/3']);
  u.stay = 2;
  const up = allenStats(u);
  assert.equal(up.mult, 1.69);
  assert.equal(up.atk, Math.round(base.atk * 1.69));
  u.dog.alive = false;
  assert.deepEqual(allenStats(u).states, ['戦闘不能']);
});

test('詳細のアレン: ステータスを全部出す(攻撃・防御・速さ・集中は持ち主と同じ、攻撃だけまての倍率)', () => {
  const s = battle([{ charId: 'matsumura-ssr-dog' }]), u = first(s);
  u.stay = 1;
  const { lines } = allenStats(u);
  assert.deepEqual(lines.map(l => l.label), ['攻撃', '防御', '速さ', '集中']);
  const own = Object.fromEntries(statLines(u).map(l => [l.key, l.now]));
  assert.equal(lines[0].now, Math.round(own.atk * 1.3));
  assert.deepEqual(lines.slice(1).map(l => l.now), [u.stats.def, own.spd, own.foc]);
});

test('詳細のアレン: 防御は持ち主の弱体・索敵が効かない、もとの値(受けるときと同じ)', () => {
  const s = battle([{ charId: 'matsumura-ssr-dog' }]), u = first(s);
  u.mods.push({ stat: 'def', mult: 0.8, turns: 1 });
  u.spots = [{ turns: 3 }, { turns: 3 }];
  assert.equal(allenStats(u).lines.find(l => l.key === 'def').now, u.stats.def);
  assert.equal(allenStats(u).lines.find(l => l.key === 'foc').now, u.stats.foc);
});

test('荷物の表示: 出すと増え、届くと消え、宛先が倒れると全部消える', () => {
  const shown = { turn: 1, units: [] };
  applyParcelBeat(shown, { parcel: { type: 'parcel', actor: 'A0', target: 'B0', due: 3 }, patch: [] });
  applyParcelBeat(shown, { parcel: { type: 'parcel', actor: 'A0', target: 'B0', due: 2 }, patch: [] });
  applyParcelBeat(shown, { parcel: { type: 'parcel', actor: 'A0', target: 'B1', due: 2 }, patch: [] });
  assert.equal(shown.parcels.length, 3);
  shown.turn = 2;
  applyParcelBeat(shown, { parcel: { type: 'deliver', actor: 'A0', target: 'B0' }, patch: [] });
  assert.deepEqual(shown.parcels, [{ from: 'A0', to: 'B0', due: 3 }, { from: 'A0', to: 'B1', due: 2 }]);
  // 再配達: 今のターンが期日の荷物がなければ、同じ宛先の一番早いものを消す
  applyParcelBeat(shown, { parcel: { type: 'deliver', actor: 'A0', target: 'B0' }, patch: [] });
  assert.deepEqual(shown.parcels, [{ from: 'A0', to: 'B1', due: 2 }]);
  applyParcelBeat(shown, { patch: [{ unit: 'B1', set: { alive: false } }] });
  assert.deepEqual(shown.parcels, []);
});

test('レイドの状態は索敵の残り時間別の個数と重なった攻撃倍率を示す', () => {
  const boss = { alive: true, charId: 'boss-dog1', anger: 2, stuns: 1, exposed: true, exposedTake: 1.5,
    spots: [3, 4, 3, 4, 3].map(turns => ({ turns })) };
  assert.deepEqual(stateLines(boss), [
    '索敵 ×5 あと4ターン×2・あと3ターン×3', '気絶 次の行動を休む', 'キレ 攻撃×1.69', '無防備 受けるダメージ×1.5',
  ]);
  assert.deepEqual(stateLines({ alive: true, charId: boss.charId, charging: true }), ['ため 次のターンにギガのしかかり']);
});

test('詳細の状態: 索敵・BAN・このキャラ宛ての荷物も出す', () => {
  const s = battle([{ charId: 'matsumura-ssr-dog' }]), u = first(s);
  u.spots = [{ turns: 2 }, { turns: 4 }];
  u.ban = { skill: 'まて', turns: 3 };
  const state = { turn: 5, units: s.units, parcels: [{ from: s.units[3].id, to: u.id, due: 7 }, { from: s.units[3].id, to: u.id, due: 5 }, { from: s.units[3].id, to: 'X', due: 6 }] };
  const name = s.units[3].name;
  assert.deepEqual(stateLines(u, state), [
    '索敵 ×2 あと4ターン・あと2ターン',
    'BAN「まて」を使えない あと3ターン',
    `${name}の荷物 あと2ターンで届く`,
    `${name}の荷物 このターンに届く`,
  ]);
});
