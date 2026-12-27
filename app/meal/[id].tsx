import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { confirmRemove } from '../../src/confirm';
import { Icon } from '../../src/components/Icon';
import { MacroDonut, MacroLegend } from '../../src/components/Nutrition';
import { WhenPanel } from '../../src/components/WhenPanel';
import { Box, Field } from '../../src/components/Panel';
import { Button, Chip, Press, Row, T, tap } from '../../src/components/ui';
import { blockKey } from '../../src/domain/foodDay';
import { mealItem, mealTotal } from '../../src/domain/nutrition';
import type { Meal } from '../../src/domain/types';
import { dayLabel, MEALS, mealNow, readAmount, showAmount } from '../../src/meals';
import { clock, isPlanned, today, useStore } from '../../src/store';
import { alpha, colors, radius, space, type } from '../../src/theme';

/**
 * A saved meal, to log: every food in one panel at the amounts it was saved with, the total on top, the
 * meal and the time it was eaten. Amounts changed or foods left out here count for this log only; "Keep in
 * the meal" saves them. Opened with a group, it is a meal already logged: the same panel with its foods,
 * meal and time (its values as logged), and Update replaces that log (also when the saved meal is gone).
 */
export default function MealSheet() {
  const params = useLocalSearchParams<{ id: string; date?: string; meal?: string; group?: string; when?: string }>();
  const router = useRouter();
  const s = useStore();
  const saved = s.savedMeals.find((x) => x.id === params.id);
  const logged = params.group ? s.entries.filter((e) => blockKey(e) === params.group) : [];
  const editing = logged.length > 0;
  const base = editing ? { id: saved?.id ?? '', name: logged[0].from ?? saved?.name ?? 'Meal', items: logged.map((e) => mealItem(e)) } : saved;
  const first = logged[0];
  const startDate = first?.date ?? params.date ?? today();
  const sticky = s.mealPick?.date === startDate ? s.mealPick.meal : null;
  const [slot, setSlot] = useState<Meal>(first?.meal ?? ((params.meal as Meal) || sticky || mealNow()));
  const [date, setDate] = useState(startDate);
  const [time, setTime] = useState(first?.time ?? clock());
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [out, setOut] = useState<Set<number>>(new Set());
  if (!base) return null;

  const amountOf = (i: number) => (typed[i] !== undefined ? readAmount(typed[i]) ?? 0 : base.items[i].amount);
  const items = base.items.map((x, i) => ({ ...x, amount: out.has(i) ? 0 : amountOf(i) }));
  const kept = items.filter((x) => x.amount > 0);
  const total = mealTotal(kept);
  const changed = out.size > 0 || items.some((x, i) => !out.has(i) && x.amount !== base.items[i].amount);
  const planned = isPlanned({ date, time });
  const slotLabel = MEALS.find((x) => x.value === slot)?.label;

  const add = () => {
    s.logMeal(base, kept, slot, date, time, editing ? logged.map((e) => e.id) : undefined);
    router.back();
  };
  const keep = () => {
    if (!saved) return;
    tap();
    s.saveMeal({ ...saved, items: kept });
    if (!editing) { setTyped({}); setOut(new Set()); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Row gap={space.sm}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="title" numberOfLines={2}>{base.name}</T>
          <T v="footnote" color={colors.dim}>{base.items.length} food{base.items.length === 1 ? '' : 's'} · {editing ? `logged ${dayLabel(first.date)}` : dayLabel(date)}</T>
        </View>
        {saved && <Press onPress={() => router.push({ pathname: '/meal-new', params: { edit: saved.id } })} style={styles.round} hitSlop={6} label="Edit meal"><Icon name="pencil" size={15} /></Press>}
        {saved && !editing && (
          <Press onPress={() => confirmRemove(`Delete ${saved.name}?`, 'The saved meal goes. Days you logged it on keep their foods.', 'Delete', () => { s.deleteMeal(saved.id); router.back(); })} style={styles.round} hitSlop={6} label="Delete meal">
            <Icon name="trash" size={15} color={colors.faint} />
          </Press>
        )}
      </Row>

      <Row gap={space.xl} style={styles.panel}>
        <MacroDonut n={total} size={96} />
        <MacroLegend n={total} />
      </Row>

      {/* Every food of the meal, in one panel */}
      <Box style={[styles.panel, { paddingVertical: space.sm, gap: 0 }]}>
        {base.items.map((x, i) => {
          const off = out.has(i);
          return (
            <Row key={`${x.foodId}${i}`} gap={space.md} style={{ paddingVertical: space.sm, opacity: off ? 0.4 : 1 }}>
              <Box style={[styles.thumb, !!x.image && { backgroundColor: '#F3F5F9' }]}>
                {x.image ? <Image source={x.image} style={{ width: 36, height: 36 }} contentFit="contain" cachePolicy="disk" /> : <Icon name="fork.knife" size={13} color={colors.cyan} />}
              </Box>
              <View style={{ flex: 1 }}>
                <T v="headline" numberOfLines={1} style={off && { textDecorationLine: 'line-through' }}>{x.name}</T>
                <T v="footnote" color={colors.dim} style={type.num}>{off ? 'Left out' : `${Math.round((x.per100.kcal * amountOf(i)) / 100)} kcal`}</T>
              </View>
              {!off && (
                <Row gap={4}>
                  <Field value={typed[i] ?? showAmount(x.amount)} onChangeText={(t) => setTyped({ ...typed, [i]: t })} keyboardType="decimal-pad" selectTextOnFocus style={[styles.amount, type.num]} />
                  <T v="label" color={colors.dim} style={{ width: 20 }}>{x.basis}</T>
                </Row>
              )}
              <Press onPress={() => { tap(); const n = new Set(out); if (off) n.delete(i); else n.add(i); setOut(n); }} hitSlop={8} label={off ? `Put back ${x.name}` : `Leave out ${x.name}`}>
                <Icon name={off ? 'arrow.uturn.backward' : 'xmark'} size={13} color={colors.faint} />
              </Press>
            </Row>
          );
        })}
      </Box>
      {changed && saved && (
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="footnote" color={colors.dim}>{editing ? 'Changed in this log.' : 'Changed for this time only.'}</T>
          <Press onPress={keep} haptic={false} hitSlop={8} disabled={!kept.length}><T v="footnote" color={colors.cyan}>Keep in the meal</T></Press>
        </Row>
      )}

      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {MEALS.map((x) => <Chip key={x.value} label={x.label} active={slot === x.value} onPress={() => { tap(); setSlot(x.value); }} />)}
      </Row>

      {/* When it was eaten (or is planned), as for a single food */}
      <WhenPanel date={date} time={time} onChange={(d, t) => { setDate(d); setTime(t); }} startOpen={params.when === '1'} />

      <Button kind="lime" icon={editing ? 'checkmark' : planned ? 'clock' : 'plus'} disabled={!kept.length} style={!kept.length && { opacity: 0.45 }}
        title={editing ? `Update · ${total.kcal} kcal at ${time}` : `${planned ? 'Plan' : 'Add'} ${total.kcal} kcal to ${slotLabel} · ${time}`} onPress={add} />
      {editing && <Button kind="danger" icon="trash" title="Remove this meal from the day" onPress={() => confirmRemove(`Remove ${base.name}?`, `Its ${logged.length} food${logged.length === 1 ? '' : 's'} leave the day. The saved meal stays.`, 'Remove', () => { s.deleteEntries(logged.map((e) => e.id)); router.back(); })} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  round: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 36, height: 36, borderRadius: radius.md, overflow: 'hidden', backgroundColor: alpha(colors.cyan, 0.12), alignItems: 'center', justifyContent: 'center' },
  amount: { minWidth: 58, paddingVertical: 7, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: colors.surface3, color: colors.text, fontSize: 16, textAlign: 'right' },
});
