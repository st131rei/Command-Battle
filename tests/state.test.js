import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBattle } from '../src/battle/state.js';
import { fighter } from './helpers.js';

test('createBattle: level を unit に持たせ、無い・不正なら 1', () => {
  const st = createBattle(
    [{ ...fighter(), level: 12 }, { ...fighter(), level: 0 }, { ...fighter(), level: 'x' }],
    [fighter(), { ...fighter(), level: 2.5 }, { ...fighter(), level: 50 }]);
  assert.deepEqual(st.units.map(u => u.level), [12, 1, 1, 1, 1, 50]);
});
