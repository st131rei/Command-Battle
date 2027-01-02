import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.js';
import { BALANCE } from '../src/data/balance.js';
import { MANAGERS, MANAGER_IDS, GACHA_TEACHERS, likes } from '../src/data/managers.js';

test('先生6人の順番・ガチャ対象・スキル', () => {
  assert.deepEqual(MANAGER_IDS, ['kamata', 'okuyama', 'fujisaki', 'hagiwara', 'hozumi', 'fukase']);
  assert.deepEqual(GACHA_TEACHERS, MANAGER_IDS.slice(0, 5));
  const kinds = ['poison', 'gauge', 'debuff', 'debuff', 'buff', 'heal'];
  MANAGER_IDS.forEach((id, i) => {
    const m = MANAGERS[id];
    assert.equal(m.id, id);
    assert.equal(m.uses, 2);
    assert.equal(m.skill.kind, kinds[i]);
    assert.deepEqual((m.skill.also ?? []).map(s => s.kind), id === 'hagiwara' ? ['dispel'] : []);
  });
  assert.equal(MANAGERS.fukase.skill.ratio, 0.10 * BALANCE.healScale);
  assert.equal(MANAGERS.fukase.skill.cure, undefined);
});

test('相性と激怒は実在する friend で指定する', () => {
  const friends = new Set(Object.values(CHARACTERS).map(c => c.friend));
  for (const m of Object.values(MANAGERS)) {
    const targets = m.likes === 'all' ? [...friends] : m.likes;
    for (const f of targets) {
      assert.ok(friends.has(f), f);
      assert.equal(likes(m.id, f), true);
    }
    for (const f of m.rage ?? []) assert.ok(friends.has(f), f);
  }
  assert.equal(likes('fukase', 'sugai'), true);
  assert.equal(likes('kamata', 'sugai'), false);
  assert.equal(likes('unknown', 'sugai'), false);
});
