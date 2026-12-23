import { dayOf, daysBetween } from './domain/dates';
import type { Meal } from './domain/types';

export const MEALS: { value: Meal; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' }, { value: 'lunch', label: 'Lunch' }, { value: 'dinner', label: 'Dinner' }, { value: 'snack', label: 'Snacks' },
];
export const mealNow = (): Meal => {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 18 ? 'snack' : 'dinner';
};

/** "Today", "Yesterday", "Tomorrow" or a short date. */
export function dayLabel(date: string, now = new Date()) {
  const days = daysBetween(dayOf(now), date);
  if (days === 0) return 'Today';
  if (days === -1) return 'Yesterday';
  if (days === 1) return 'Tomorrow';
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** A typed amount: "45", "45,5" or "45.5"; null while it is not a number yet. */
export const readAmount = (t: string) => {
  const n = parseFloat(t.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export const showAmount = (n: number) => String(Math.round(n * 10) / 10);
