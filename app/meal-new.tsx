import { Image } from 'expo-image';import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '../src/components/Icon';
import { MacroDonut, MacroLegend } from '../src/components/Nutrition';
import { Box, Field } from '../src/components/Panel';
import { Button, Press, Row, T, tap } from '../src/components/ui';
import { mealItem, mealTotal } from '../src/domain/nutrition';
import type { Meal, MealItem } from '../src/domain/types';
import { dayLabel, MEALS, readAmount, showAmount } from '../src/meals';
import { today, uid, useStore } from '../src/store';
import { alpha, colors, radius, space, type } from '../src/theme';

/**
 * Makes a saved meal from what was eaten on the day shown on the Food tab: tick the foods that went in
 * (each at the amount logged, which can be changed here), name it, save. With `edit`, changes a saved
 * meal: its name, its foods' amounts, or foods left out.
 */
export default function MealNew() {
  const params = useLocalSearchParams<{ date?: string; edit?: string }>();
  const router = useRouter();
  const s = useStore();
  const date = params.date || today();
  const old = params.edit ? s.savedMeals.find((m) => m.id === params.edit) : undefined;

  // The rows to pick from: the day's foods by meal (breakfast first), or the saved meal's foods.
  const rows: { key: string; item: MealItem; slot?: Meal }[] = old
    ? old.items.map((item, i) => ({ key: `i${i}`, item }))
    : MEALS.flatMap((m) => s.entries
      .filter((e) => e.date === date && e.meal === m.value)
      .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''))
      .map((e) => ({ key: e.id, item: mealItem(e, s.foods[e.foodId]), slot: m.value })));

  const [name, setName] = useState(old?.name ?? '');
  const [picked, setPicked] = useState<Set<string>>(() => new Set(old ? rows.map((r) => r.key) : []));
  const [typed, setTyped] = useState<Record<string, string>>({});
  const amountOf = (r: (typeof rows)[number]) => (typed[r.key] !== undefined ? readAmount(typed[r.key]) ?? 0 : r.item.amount);
  const chosen = rows.filter((r) => picked.has(r.key)).map((r) => ({ ...r.item, amount: amountOf(r) })).filter((x) => x.amount > 0);
  const total = mealTotal(chosen);
  const ok = name.trim().length > 0 && chosen.length > 0;

  const toggle = (key: string) => {
    tap();
    const next = new Set(picked);
    if (next.has(key)) next.delete(key); else next.add(key);
    setPicked(next);
  };
  const toggleSlot = (slot: Meal) => {
    tap();
    const keys = rows.filter((r) => r.slot === slot).map((r) => r.key);
    const all = keys.every((k) => picked.has(k));
    const next = new Set(picked);
    keys.forEach((k) => (all ? next.delete(k) : next.add(k)));
    setPicked(next);
  };
  const save = () => {
    if (!ok) return;
    const at = new Date().toISOString();
    s.saveMeal({ id: old?.id ?? uid(), name: name.trim(), items: chosen, createdAt: old?.createdAt ?? at, lastUsed: old?.lastUsed ?? at });
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={{ gap: 2 }}>
        <T v="title">{old ? 'Edit meal' : 'New meal'}</T>
        <T v="footnote" color={colors.dim}>{old ? 'Rename it, change amounts, or untick a food to leave it out.' : `From ${dayLabel(date).toLowerCase() === 'today' ? 'today' : dayLabel(date)}: tick what went in, at the amounts you ate.`}</T>
      </View>

      <Field value={name} onChangeText={setName} placeholder="Meal name (Usual breakfast, Post-workout…)" placeholderTextColor={colors.faint} style={styles.name} returnKeyType="done" />

      {!rows.length ? (
        <Box style={styles.panel}>
          <T v="callout" color={colors.dim}>Nothing logged {dayLabel(date).toLowerCase() === 'today' ? 'today' : `on ${dayLabel(date)}`} yet. Log the foods first, or swipe the Food tab to the day you ate them.</T>
        </Box>
      ) : (
        <>
          {/* The total of what is ticked */}
          <Row gap={space.xl} style={styles.panel}>
            <MacroDonut n={total} size={96} />
            <MacroLegend n={total} />
          </Row>

          <Box style={[styles.panel, { paddingVertical: space.sm, gap: 0 }]}>
            {rows.map((r, i) => {
              // A small heading where a meal of the day starts.
              const head = r.slot && r.slot !== rows[i - 1]?.slot;
              const on = picked.has(r.key);
              return (
                <View key={r.key}>
                  {head && (
                    <Row style={{ justifyContent: 'space-between', paddingTop: space.sm, paddingBottom: 2 }}>
                      <T v="caption" color={colors.faint}>{MEALS.find((m) => m.value === r.slot)?.label}</T>
                      <Press onPress={() => toggleSlot(r.slot!)} haptic={false} hitSlop={8}>
                        <T v="caption" color={colors.cyan}>{rows.filter((x) => x.slot === r.slot).every((x) => picked.has(x.key)) ? 'None' : 'All'}</T>
                      </Press>
                    </Row>
                  )}
                  <Row gap={space.md} style={{ paddingVertical: space.sm, opacity: on ? 1 : 0.5 }}>
                    <Press onPress={() => toggle(r.key)} haptic={false} style={{ flex: 1 }} label={`${on ? 'Leave out' : 'Add'} ${r.item.name}`}>
                      <Row gap={space.md}>
                        <Box style={[styles.check, on && { backgroundColor: colors.lime, borderColor: colors.lime }]}>
                          {on && <Icon name="checkmark" size={12} color={colors.black} />}
                        </Box>
                        <Box style={[styles.thumb, !!r.item.image && { backgroundColor: '#F3F5F9' }]}>
                          {r.item.image ? <Image source={r.item.image} style={{ width: 36, height: 36 }} contentFit="contain" cachePolicy="disk" /> : <Icon name="fork.knife" size={13} color={colors.cyan} />}
                        </Box>
                        <View style={{ flex: 1 }}>
                          <T v="headline" numberOfLines={1}>{r.item.name}</T>
                          <T v="footnote" color={colors.dim} style={type.num}>{Math.round((r.item.per100.kcal * amountOf(r)) / 100)} kcal</T>
                        </View>
                      </Row>
                    </Press>
                    <Row gap={4}>
                      <Field
                        value={typed[r.key] ?? showAmount(r.item.amount)}
                        onChangeText={(t) => { setTyped({ ...typed, [r.key]: t }); if (!on) setPicked(new Set(picked).add(r.key)); }}
                        keyboardType="decimal-pad" selectTextOnFocus
                        style={[styles.amount, type.num]}
                      />
                      <T v="label" color={colors.dim} style={{ width: 20 }}>{r.item.basis}</T>
                    </Row>
                  </Row>
                </View>
              );
            })}
          </Box>
        </>
      )}

      <Button kind="lime" icon="checkmark" title={old ? 'Save changes' : chosen.length ? `Save meal · ${chosen.length} food${chosen.length === 1 ? '' : 's'}` : 'Save meal'} disabled={!ok} onPress={save} style={!ok && { opacity: 0.45 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  name: { paddingVertical: 13, paddingHorizontal: space.lg, borderRadius: radius.md, backgroundColor: colors.surface2, color: colors.text, fontSize: 17, fontWeight: '600' },
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  check: { width: 22, height: 22, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 36, height: 36, borderRadius: radius.md, overflow: 'hidden', backgroundColor: alpha(colors.cyan, 0.12), alignItems: 'center', justifyContent: 'center' },
  amount: { minWidth: 58, paddingVertical: 7, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: colors.surface3, color: colors.text, fontSize: 16, textAlign: 'right' },
});
