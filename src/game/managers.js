import { MANAGER_IDS } from '../data/managers.js';
import { TEAM_SLOTS, validTeamSlot } from './teams.js';

export function ownedTeachers(save) {
  const ids = Array.isArray(save.teachers) ? save.teachers : [];
  return [...new Set(['fukase', ...ids.filter(id => MANAGER_IDS.includes(id))])];
}

export function grantTeacher(save, id) {
  const teachers = ownedTeachers(save);
  if (!MANAGER_IDS.includes(id) || teachers.includes(id)) return save;
  return { ...save, teachers: [...teachers, id] };
}

// 担任は必ず付く(2027-01-03)。付けていない・持っていない先生なら、全員が持っているふかせ
export const DEFAULT_MANAGER = 'fukase';
export function managerOf(save, slot) {
  const id = validTeamSlot(slot) && Array.isArray(save.managers) ? save.managers[slot] : null;
  return ownedTeachers(save).includes(id) ? id : DEFAULT_MANAGER;
}

export function normalizeManagers(save) {
  return {
    teachers: ownedTeachers(save),
    managers: Array.from({ length: TEAM_SLOTS }, (_, i) => managerOf(save, i)),
  };
}

export function setManager(save, slot, id) {
  if (!validTeamSlot(slot) || (id !== null && !ownedTeachers(save).includes(id))) return save;
  const { managers } = normalizeManagers(save);
  managers[slot] = id;
  return { ...save, managers };
}
