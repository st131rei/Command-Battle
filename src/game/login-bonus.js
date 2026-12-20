import { LOGIN_BONUS } from '../data/login-bonus.js';

export function dayKey(now) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}

export function normalizeLoginBonus(raw) {
  const { count, last } = raw ?? {};
  return {
    count: Number.isSafeInteger(count) && count >= 0 ? count : 0,
    last: typeof last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(last) ? last : '',
  };
}

export function loginBonusToday(save, now) {
  const { count, last } = normalizeLoginBonus(save.loginBonus);
  if (last >= dayKey(now)) return null;
  const index = count % LOGIN_BONUS.length;
  return { day: index + 1, reward: LOGIN_BONUS[index] };
}

export function claimLoginBonus(save, now) {
  const bonus = loginBonusToday(save, now);
  if (!bonus) return null;
  const { count } = normalizeLoginBonus(save.loginBonus);
  const next = { ...save, loginBonus: { count: count + 1, last: dayKey(now) } };
  for (const [key, amount] of Object.entries(bonus.reward)) {
    next[key] = (save[key] ?? 0) + amount;
  }
  return { save: next, ...bonus };
}
