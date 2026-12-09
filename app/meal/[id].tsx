import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { confirmRemove } from '../../src/confirm';
import { Icon } from '../../src/components/Icon';
import { MacroDonut, MacroLegend } from '../../src/components/Nutrition';
import { Button, Chip, Press, Row, T, tap } from '../../src/components/ui';
import { mealTotal } from '../../src/domain/nutrition';
import type { Meal } from '../../src/domain/types';
import { dayLabel, MEALS, mealNow, readAmount, showAmount } from '../../src/meals';
import { clock, isPlanned, today, useStore } from '../../src/store';
import { alpha, colors, radius, space, type } from '../../src/theme';

/**
 * A saved meal, to log: every food in one panel at the amounts it was saved with, the total on top.
 * Amounts changed or foods left out here count for this log only; "Keep in the meal" saves them.
 */
export default function MealSheet() {
  const params = useLocalSearchParams<{ id: string; date?: string; meal?: string }>();
  const router = useRouter();
  const s = useStore();
  const m = s.savedMeals.find((x) => x.id === params.id);
  const date = params.date || today();
  const sticky = s.mealPick?.date === date ? s.mealPick.meal : null;
  const [slot, setSlot] = useState<Meal>((params.meal as Meal) || sticky || mealNow());
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [out, setOut] = useState<Set<number>>(new Set());
  if (!m) return null;

  const amountOf = (i: number) => (typed[i] !== undefined ? readAmount(typed[i]) ?? 0 : m.items[i].amount);
  const items = m.items.map((x, i) => ({ ...x, amount: out.has(i) ? 0 : amountOf(i) }));
  const logged = items.filter((x) => x.amount > 0);
  const total = mealTotal(logged);
  const changed = out.size > 0 || items.some((x, i) => !out.has(i) && x.amount !== m.items[i].amount);
  const time = clock();
  const planned = isPlanned({ date, time });

  const add = () => {
    s.logMeal(m, logged, slot, date, time);
    router.back();
  };
  const keep = () => {
    tap();
    s.saveMeal({ ...m, items: logged });
    setTyped({});
    setOut(new Set());
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Row gap={space.sm}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="title" numberOfLines={2}>{m.name}</T>
          <T v="footnote" color={colors.dim}>{m.items.length} food{m.items.length === 1 ? '' : 's'} · {dayLabel(date)}</T>
        </View>
        <Press onPress={() => router.push({ pathname: '/meal-new', params: { edit: m.id } })} style={styles.round} hitSlop={6} label="Edit meal"><Icon name="pencil" size={15} /></Press>
        <Press onPress={() => confirmRemove(`Delete ${m.name}?`, 'The saved meal goes. Days you logged it on keep their foods.', 'Delete', () => { s.deleteMeal(m.id); router.back(); })} style={styles.round} hitSlop={6} label="Delete meal">
          <Icon name="trash" size={15} color={colors.faint} />
        </Press>
      </Row>

      <Row gap={space.xl} style={styles.panel}>
        <MacroDonut n={total} size={96} />
        <MacroLegend n={total} />
      </Row>

      {/* Every food of the meal, in one panel */}
      <View style={[styles.panel, { paddingVertical: space.sm, gap: 0 }]}>
        {m.items.map((x, i) => {
          const off = out.has(i);
          return (
            <Row key={`${x.foodId}${i}`} gap={space.md} style={{ paddingVertical: space.sm, opacity: off ? 0.4 : 1 }}>
              <View style={[styles.thumb, !!x.image && { backgroundColor: '#F3F5F9' }]}>
                {x.image ? <Image source={x.image} style={{ width: 36, height: 36 }} contentFit="contain" cachePolicy="disk" /> : <Icon name="fork.knife" size={13} color={colors.cyan} />}
              </View>
              <View style={{ flex: 1 }}>
                <T v="headline" numberOfLines={1} style={off && { textDecorationLine: 'line-through' }}>{x.name}</T>
                <T v="footnote" color={colors.dim} style={type.num}>{off ? 'Left out' : `${Math.round((x.per100.kcal * amountOf(i)) / 100)} kcal`}</T>
              </View>
              {!off && (
                <Row gap={4}>
                  <TextInput value={typed[i] ?? showAmount(x.amount)} onChangeText={(t) => setTyped({ ...typed, [i]: t })} keyboardType="decimal-pad" selectTextOnFocus style={[styles.amount, type.num]} />
                  <T v="label" color={colors.dim} style={{ width: 20 }}>{x.basis}</T>
                </Row>
              )}
              <Press onPress={() => { tap(); const n = new Set(out); if (off) n.delete(i); else n.add(i); setOut(n); }} hitSlop={8} label={off ? `Put back ${x.name}` : `Leave out ${x.name}`}>
                <Icon name={off ? 'arrow.uturn.backward' : 'xmark'} size={13} color={colors.faint} />
              </Press>
            </Row>
          );
        })}
      </View>
      {changed && (
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="footnote" color={colors.dim}>Changed for this time only.</T>
          <Press onPress={keep} haptic={false} hitSlop={8} disabled={!logged.length}><T v="footnote" color={colors.cyan}>Keep in the meal</T></Press>
        </Row>
      )}

      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {MEALS.map((x) => <Chip key={x.value} label={x.label} active={slot === x.value} onPress={() => { tap(); setSlot(x.value); }} />)}
      </Row>

      <Button kind="lime" icon={planned ? 'clock' : 'plus'} disabled={!logged.length} style={!logged.length && { opacity: 0.45 }}
        title={`${planned ? 'Plan' : 'Add'} ${total.kcal} kcal to ${MEALS.find((x) => x.value === slot)?.label}`} onPress={add} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  round: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 36, height: 36, borderRadius: 9, overflow: 'hidden', backgroundColor: alpha(colors.cyan, 0.12), alignItems: 'center', justifyContent: 'center' },
  amount: { minWidth: 58, paddingVertical: 7, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: colors.surface3, color: colors.text, fontSize: 16, textAlign: 'right' },
});
