import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, newSave, exportSave, importSave } from '../src/game/save.js';
import { ownedTeachers, grantTeacher, managerOf, setManager } from '../src/game/managers.js';
import { TEAM_SLOTS } from '../src/game/teams.js';

test('旧セーブは全枠ふかせ(担任は必ず付く)、ふかせは配布済み', () => {
  const old = newSave();
  delete old.teachers;
  delete old.managers;
  assert.deepEqual(ownedTeachers(old), ['fukase']);
  assert.equal(managerOf(old, 0), 'fukase');
  const restored = normalize(old);
  for (let i = 0; i < TEAM_SLOTS; i++) assert.equal(managerOf(restored, i), 'fukase');
  assert.deepEqual(setManager(restored, 1, 'fukase').managers, ['fukase', 'fukase', 'fukase']);
});

test('未知・未所持の監督と壊れた一覧を除外する', () => {
  const raw = { ...newSave(), teachers: ['kamata', 'kamata', 'constructor'], managers: ['hozumi', 'constructor', 'kamata', 'fukase'] };
  assert.equal(managerOf(raw, 0), 'fukase');
  assert.equal(managerOf(raw, 1), 'fukase');
  assert.deepEqual(normalize(raw).managers, ['fukase', 'fukase', 'kamata']);
  assert.deepEqual(normalize(raw).teachers, ['fukase', 'kamata']);
  assert.deepEqual(normalize({ ...raw, teachers: 'kamata' }).managers, ['fukase', 'fukase', 'fukase']);
});

test('編成ごとに保存・解除でき、未所持の指定は無視する', () => {
  const s = setManager(setManager(grantTeacher(newSave(), 'kamata'), 0, 'fukase'), 2, 'kamata');
  assert.equal(setManager(s, 2, 'hozumi'), s);
  assert.equal(setManager(s, -1, null), s);
  const restored = importSave(exportSave(s)).save;
  assert.equal(managerOf(restored, 2), 'kamata');
  assert.equal(managerOf(setManager(restored, 2, null), 2), 'fukase');
});
