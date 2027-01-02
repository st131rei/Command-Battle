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

export function managerOf(save, slot) {
  if (!validTeamSlot(slot) || !Array.isArray(save.managers)) return null;
  const id = save.managers[slot];
  return ownedTeachers(save).includes(id) ? id : null;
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
