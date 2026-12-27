import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RANK, rankOf, normalizeProfile, recordBattle, resultOf, winRate, rankText, MODES } from '../src/game/profile.js';
import { newSave, normalize } from '../src/game/save.js';

test('ランクは経験値で上がり、だんだん上がりにくい。最大50', () => {
  assert.deepEqual(rankOf(0), { rank: 1, into: 0, need: 40 });
  assert.equal(rankOf(39).rank, 1);
  assert.equal(rankOf(40).rank, 2);
  assert.ok(RANK.need(49) > RANK.need(10));
  assert.deepEqual(rankOf(10 ** 9), { rank: 50, into: 0, need: 0 });
});

test('1戦の記録: 種類ごとの勝敗、経験値、ランクが上がると石100。降参は経験値なし', () => {
  let s = normalize(newSave());
  const st = s.stones;
  let r = recordBattle(s, 'cpu', 'win');
  assert.equal(r.gained, 30);
  assert.deepEqual(r.save.records.cpu, { win: 1, lose: 0, draw: 0 });
  assert.equal(r.ups, 0);
  r = recordBattle(r.save, 'online', 'lose');
  assert.equal(r.save.playerExp, 40);
  assert.equal(r.ups, 1);
  assert.equal(r.save.stones, st + 100);
  assert.match(rankText(r), /ランク 2 に上がった！ 星片 \+100/);
  r = recordBattle(r.save, 'friendRt', 'lose', { surrendered: true });
  assert.equal(r.gained, 0);
  assert.deepEqual(r.save.records.friendRt, { win: 0, lose: 1, draw: 0 });
  assert.equal(recordBattle(s, 'nope', 'win').save, s);
});

test('古いセーブはランク1・記録なし・プロフィール空。おかしな値は直す', () => {
  const s = normalize({ stones: 5, profile: { name: '  たろう  ', icon: 'nobody', comment: 'あ'.repeat(30) }, playerExp: -3, records: { cpu: { win: 2, lose: 'x' } } });
  assert.deepEqual(s.profile, { name: 'たろう', icon: '', comment: 'あ'.repeat(20) });
  assert.equal(s.playerExp, 0);
  assert.deepEqual(s.records.cpu, { win: 2, lose: 0, draw: 0 });
  assert.deepEqual(Object.keys(s.records), MODES);
  assert.equal(normalize({ profile: { icon: 'nakata-ssr' } }).profile.icon, 'nakata-ssr');
});

test('勝率と勝ち負けの判定', () => {
  assert.equal(winRate({ win: 1, lose: 2, draw: 0 }), '33.3%');
  assert.equal(winRate({ win: 0, lose: 0, draw: 0 }), '—');
  assert.equal(resultOf('A', 'A'), 'win');
  assert.equal(resultOf('B', 'A'), 'lose');
  assert.equal(resultOf('draw', 'A'), 'draw');
});

test('新しい版の勝敗の記録(知らないモード)は消さない', () => {
  const s = normalize({ stones: 0, records: { cpu: { win: 1, lose: 0, draw: 0 }, raidPvp: { win: 9, lose: 0, draw: 0 } } });
  assert.deepEqual(s.records.raidPvp, { win: 9, lose: 0, draw: 0 });
  assert.deepEqual(s.records.cpu, { win: 1, lose: 0, draw: 0 });
  const r = recordBattle(s, 'cpu', 'win');
  assert.deepEqual(r.save.records.raidPvp, { win: 9, lose: 0, draw: 0 });
});
