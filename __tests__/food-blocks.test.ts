// A saved meal logged on the Food tab stays one block: changing one of its foods keeps it in the block,
// changing the whole meal replaces it in one step, and its calories do not drift when nothing changed.
import { blocks } from '../src/domain/foodDay';
import { mealItem } from '../src/domain/nutrition';
import type { Food, MealItem } from '../src/domain/types';
import { useStore } from '../src/store';

const per100 = (kcal: number, protein: number) => ({ kcal, protein, carbs: 10, fat: 3, fiber: 1, sugar: 2, satFat: 1, salt: 0 });
const item = (foodId: string, name: string, amount: number, kcal: number): MealItem => ({ foodId, name, brand: null, image: null, basis: 'g', amount, per100: per100(kcal, 12) });
const food = (id: string, name: string, kcal: number): Food => ({ id, barcode: null, name, brand: null, image: null, basis: 'g', per100: per100(kcal, 12), servingSize: null, servingLabel: null, nutriScore: null, nova: null, favorite: false, lastUsed: '2030-01-01T00:00:00Z' });

beforeEach(() => useStore.setState({ entries: [], foods: { oats: food('oats', 'Oats', 379), milk: food('milk', 'Milk', 46) }, savedMeals: [] }));

test('one food of a logged meal changed: it stays in the block', () => {
  const s = useStore.getState();
  s.logMeal({ id: 'm', name: 'Oats bowl' }, [item('oats', 'Oats', 80, 379), item('milk', 'Milk', 200, 46)], 'breakfast', '2030-01-07', '08:00');
  const [oats] = useStore.getState().entries;
  // What the food sheet does on Update for an entry of a logged meal.
  useStore.getState().deleteEntry(oats.id);
  useStore.getState().logFood(food('oats', 'Oats', 379), 100, 'breakfast', '2030-01-07', { ...oats.nutrients, kcal: 379 }, '08:15', { group: oats.group, from: oats.from, loggedAt: oats.loggedAt });
  const out = blocks(useStore.getState().entries);
  expect(out).toHaveLength(1);
  expect(out[0].kind === 'meal' && out[0].entries.map((e) => e.amount).sort()).toEqual([100, 200]);
});

test('the whole meal changed (time, meal): replaced in one step, same calories when amounts are unchanged', () => {
  useStore.getState().logMeal({ id: 'm', name: 'Oats bowl' }, [item('oats', 'Oats', 83, 379), item('milk', 'Milk', 250, 52.4)], 'breakfast', '2030-01-07', '08:00');
  const before = useStore.getState().entries;
  useStore.getState().logMeal({ id: 'm', name: 'Oats bowl' }, before.map((e) => mealItem(e)), 'lunch', '2030-01-07', '12:30', before.map((e) => e.id));
  const after = useStore.getState().entries;
  expect(after).toHaveLength(2);
  expect(after.every((e) => e.meal === 'lunch' && e.time === '12:30' && e.group === after[0].group)).toBe(true);
  expect(after.map((e) => e.nutrients.kcal)).toEqual(before.map((e) => e.nutrients.kcal));
  useStore.getState().deleteEntries(after.map((e) => e.id));
  expect(useStore.getState().entries).toHaveLength(0);
});
