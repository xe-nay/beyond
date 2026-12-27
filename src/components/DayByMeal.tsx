// The day by meal: each meal's share of the day's calories, then where each macro came from, split by meal.
// Meals keep one colour each everywhere (the day's order, light to deep); every segment wide enough carries
// its percentage, and a tap on a meal in the key picks it out in every bar.
import { useState } from 'react';
import { View } from 'react-native';

import { mealShares, percents } from '../domain/foodDay';
import type { FoodEntry, Meal } from '../domain/types';
import { MEALS } from '../meals';
import { colors, mealInk, mealTint, space, type, radius } from '../theme';
import { Box } from './Panel';
import { Card, Press, Row, T } from './ui';

/** By the time of day, not the list order of the Food tab (snacks come between lunch and dinner). */
const DAY: Meal[] = ['breakfast', 'lunch', 'snack', 'dinner'];
const label = (m: Meal) => MEALS.find((x) => x.value === m)?.label ?? m;
const ROWS = [
  { key: 'kcal', name: 'Calories', dot: null },
  { key: 'protein', name: 'Protein', dot: colors.protein },
  { key: 'carbs', name: 'Carbs', dot: colors.carbs },
  { key: 'fat', name: 'Fat', dot: colors.fat },
] as const;

export function DayByMeal({ eaten }: { eaten: FoodEntry[] }) {
  const [focus, setFocus] = useState<Meal | null>(null);
  const shares = mealShares(eaten, DAY);
  const withFood = shares.filter((x) => x.n.kcal > 0);
  if (!withFood.length) return null;
  const most = (k: 'protein' | 'fat') => withFood.reduce((a, b) => (b.n[k] > a.n[k] ? b : a));
  const p = most('protein'), f = most('fat');

  return (
    <Card style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="headline">Your day by meal</T>
        <T v="footnote" color={colors.faint}>{focus ? 'tap again to show all' : 'tap a meal'}</T>
      </Row>
      <Row gap={6}>
        {shares.map((x) => (
          <Press key={x.meal} haptic={false} onPress={() => setFocus(focus === x.meal ? null : x.meal)} style={{ flex: 1, minWidth: 0, opacity: focus && focus !== x.meal ? 0.4 : 1 }} label={`${label(x.meal)}: ${Math.round(x.n.kcal)} kcal`}>
            <Row gap={4}><View style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: mealTint[x.meal] }} /><T v="footnote" style={{ fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{label(x.meal)}</T></Row>
            <T v="footnote" color={colors.dim} style={type.num}>{x.first ?? '—'}</T>
          </Press>
        ))}
      </Row>
      {ROWS.map((r, i) => {
        const parts = shares.map((x) => x[r.key]);
        const pct = percents(parts);
        return (
          <View key={r.key} style={{ gap: 4, marginTop: i === 1 ? space.sm : 0 }}>
            {i === 1 && <T v="caption" color={colors.faint}>Where each macro came from</T>}
            <Row gap={space.sm}>
              <Row gap={6} style={{ width: 74 }}>
                {r.dot && <View style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: r.dot }} />}
                <T v="footnote" style={{ fontWeight: '600' }}>{r.name}</T>
              </Row>
              <View style={{ flex: 1, flexDirection: 'row', gap: 2, height: i === 0 ? 30 : 24 }} accessibilityLabel={`${r.name}: ${shares.map((x, j) => `${label(x.meal)} ${pct[j]}%`).join(', ')}`}>
                {shares.map((x, j) => parts[j] > 0 && (
                  <Box key={x.meal} style={{ flex: parts[j], minWidth: 3, backgroundColor: mealTint[x.meal], borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', opacity: focus && focus !== x.meal ? 0.25 : 1 }}>
                    {parts[j] >= 0.1 && <T style={[type.num, { fontSize: 11, fontWeight: '700' }]} color={mealInk[x.meal]} numberOfLines={1}>{pct[j]}%</T>}
                  </Box>
                ))}
              </View>
            </Row>
          </View>
        );
      })}
      {withFood.length > 1 && (
        <T v="footnote" color={colors.faint}>
          {label(p.meal)} gave the most protein ({Math.round(p.n.protein)} g){f.meal !== p.meal ? `, ${label(f.meal).toLowerCase()} the most fat (${Math.round(f.n.fat)} g)` : ' and fat'}.
        </T>
      )}
    </Card>
  );
}
