// A day's food as the Food tab shows it: the foods of one saved-meal log as one block, and how the day's
// calories and each macro split between the meals.
import { sum } from './nutrition.ts';
import type { FoodEntry, Meal, Nutrients } from './types.ts';

/**
 * The block a food belongs to: one log of a saved meal. Logs since the group id carry it; older ones are
 * recognised by the meal's name and the moment it was added (every food of one log shares both).
 */
export const blockKey = (e: FoodEntry): string | null => e.group ?? (e.from ? `${e.from}|${e.loggedAt}` : null);

export type Block = { kind: 'meal'; key: string; name: string; entries: FoodEntry[] } | { kind: 'food'; entry: FoodEntry };

/** One meal's foods in order of time, those logged together from a saved meal folded into one block. */
export function blocks(list: FoodEntry[]): Block[] {
  const sorted = [...list].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.loggedAt.localeCompare(b.loggedAt));
  const out: Block[] = [];
  const open = new Map<string, Extract<Block, { kind: 'meal' }>>();
  for (const e of sorted) {
    const k = blockKey(e);
    if (!k) { out.push({ kind: 'food', entry: e }); continue; }
    const b = open.get(k);
    if (b) b.entries.push(e);
    else { const nb = { kind: 'meal' as const, key: k, name: e.from ?? 'Meal', entries: [e] }; open.set(k, nb); out.push(nb); }
  }
  return out;
}

export interface MealShare { meal: Meal; n: Nutrients; first: string | null; kcal: number; protein: number; carbs: number; fat: number }

/**
 * Each meal's part of the day (0–1): of the calories and of each macro's grams, from the foods eaten. A
 * meal with nothing is 0; a day with nothing gives all zeros, never a division by zero.
 */
export function mealShares(eaten: FoodEntry[], meals: Meal[]): MealShare[] {
  const day = sum(eaten.map((e) => e.nutrients));
  const part = (v: number, of: number) => (of > 0 ? v / of : 0);
  return meals.map((meal) => {
    const list = eaten.filter((e) => e.meal === meal);
    const n = sum(list.map((e) => e.nutrients));
    const first = list.map((e) => e.time).filter((t): t is string => !!t).sort()[0] ?? null;
    return { meal, n, first, kcal: part(n.kcal, day.kcal), protein: part(n.protein, day.protein), carbs: part(n.carbs, day.carbs), fat: part(n.fat, day.fat) };
  });
}

/** Whole percentages of the parts that add up to 100 (largest remainder), so a bar's labels never read 101%. */
export function percents(parts: number[]): number[] {
  const total = parts.reduce((a, b) => a + b, 0);
  if (total <= 0) return parts.map(() => 0);
  const raw = parts.map((p) => (p / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return out;
}
