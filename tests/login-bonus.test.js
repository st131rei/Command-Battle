import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSave, normalize } from '../src/game/save.js';
import { dayKey, loginBonusToday, claimLoginBonus, normalizeLoginBonus } from '../src/game/login-bonus.js';

const before = Date.parse('2026-12-21T14:59:00Z');
const midnight = Date.parse('2026-12-21T15:00:00Z');

test('初回と同日の二重受け取り、日本時間の0時', () => {
  assert.equal(dayKey(before), '2026-12-21');
  assert.equal(dayKey(midnight), '2026-12-22');
  const original = normalize(newSave());
  assert.equal('loginBonus' in original, false);
  assert.deepEqual(loginBonusToday(original, before), { day: 1, reward: { stones: 100 } });
  const { save } = claimLoginBonus(original, before);
  assert.equal(save.stones, original.stones + 100);
  assert.deepEqual(normalize(save).loginBonus, { count: 1, last: '2026-12-21' });
  assert.equal(loginBonusToday(save, before), null);
  assert.equal(claimLoginBonus(save, before), null);
  assert.deepEqual(loginBonusToday(save, midnight), { day: 2, reward: { candy: 10 } });
});

test('7日目は2種類を受け取り次は1日目', () => {
  const original = { ...newSave(), loginBonus: { count: 6, last: '' } };
  const { save, day } = claimLoginBonus(original, before);
  assert.equal(day, 7);
  assert.equal(save.stones, original.stones + 500);
  assert.equal(save.shards, original.shards + 20);
  assert.equal(loginBonusToday(save, midnight).day, 1);
});

test('休みと時計の巻き戻し', () => {
  const save = { loginBonus: { count: 2, last: '2026-12-17' } };
  assert.equal(loginBonusToday(save, before).day, 3);
  save.loginBonus.last = '2026-12-22';
  assert.equal(loginBonusToday(save, before), null);
  assert.equal(claimLoginBonus(save, before), null);
  assert.deepEqual(normalizeLoginBonus({ count: -1, last: 5 }), { count: 0, last: '' });
});
