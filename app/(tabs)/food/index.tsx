import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { Bell } from '../../../src/components/Bell';
import { DayFlash, shortDate } from '../../../src/components/DayFlash';
import { DailyIntake } from '../../../src/components/DailyIntake';
import { Icon, type IconName } from '../../../src/components/Icon';
import { NutritionCard } from '../../../src/components/NutritionCard';
import { Box } from '../../../src/components/Panel';
import { Card, Chip, Press, Row, Screen, Section, T } from '../../../src/components/ui';
import { daysBetween } from '../../../src/domain/dates';
import { macroEnergy, mealTotal } from '../../../src/domain/nutrition';
import type { FoodEntry } from '../../../src/domain/types';
import { MEALS } from '../../../src/meals';
import { eatenOn, isPlanned, today, useStore } from '../../../src/store';
import { alpha, colors, mealTint, radius, space, type } from '../../../src/theme';
import { useDaySwipe } from '../../../src/useDaySwipe';
import { InnerSlider } from '../../../src/components/InnerSlider';
import { DayByMeal } from '../../../src/components/DayByMeal';
import { MealBlock } from '../../../src/components/MealBlock';
import { confirmRemove } from '../../../src/confirm';
import { blockKey, blocks, mealShares, percents } from '../../../src/domain/foodDay';

export default function Food() {
  const router = useRouter();
  const reduced = useReducedMotion();
  const s = useStore();
  const [offset, setOffset] = useState(0);
  const lastTap = useRef(0);
  // Opened from a day's Edit: show that day.
  const { date: asked } = useLocalSearchParams<{ date?: string }>();
  useEffect(() => {
    if (asked) setOffset(daysBetween(today(), asked));
  }, [asked]);
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const date = today(d);
  const entries = s.entries.filter((e) => e.date === date);
  const total = eatenOn(s, date);
  // Eaten (not planned) foods: what the day-by-meal card and each meal's share are made of.
  const eaten = entries.filter((e) => !isPlanned(e));
  const shares = mealShares(eaten, MEALS.map((m) => m.value));
  const dayPct = percents(shares.map((x) => x.n.kcal));
  // The saved meal a logged block came from (by name), for its sheet; a deleted one opens the log alone.
  const mealIdOf = (name: string) => s.savedMeals.find((x) => x.name === name)?.id ?? 'logged';
  // Every product you have used, favourites and the most recent first; one card per product even when
  // it is also saved under a scanned barcode.
  const recent = useMemo(() => {
    const seen = new Set<string>();
    return Object.values(s.foods)
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.lastUsed.localeCompare(a.lastUsed))
      .filter((f) => { const k = `${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }, [s.foods]);

  // Swipe sideways anywhere on the page to change day; the day stays in the title (also once scrolled),
  // an amber Today chip appears away from today, and the new day shows big for a moment.
  const last = 14;
  const atEnd = offset >= last;
  const { gesture: swipe, style: slide, go } = useDaySwipe((n) => setOffset((o) => Math.max(-365, Math.min(last, o + n))), (n) => n < 0 || offset < last);

  return (
    <GestureDetector gesture={swipe}>
    <View style={{ flex: 1 }}>
    <Screen>
      <Stack.Screen options={{ title: offset === 0 ? 'Food' : shortDate(date), headerRight: () => <Bell /> }} />
      {/* Day switcher */}
      <Row style={{ justifyContent: 'space-between', marginTop: -space.sm }}>
        <Press onPress={() => go(-1)} hitSlop={10}><Icon name="chevron.left" size={16} color={colors.dim} /></Press>
        {/* Two taps on the date go back to today. */}
        <Press haptic={false} label="Day; tap twice for today" onPress={() => { const now = Date.now(); if (now - lastTap.current < 400) setOffset(0); lastTap.current = now; }}>
        <Animated.View key={offset} entering={reduced ? undefined : FadeIn.duration(180)}><T v="headline" color={offset === 0 ? colors.text : colors.amber}>{offset === 0 ? 'Today' : offset === -1 ? 'Yesterday' : offset === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</T></Animated.View>
        </Press>
        <Press onPress={() => go(1)} hitSlop={10} disabled={atEnd}><Icon name="chevron.right" size={16} color={colors.dim} /></Press>
      </Row>

      <Animated.View style={[{ gap: space.lg }, slide]}>
      <DailyIntake date={date} />

      <NutritionCard n={total} targets={s.targets} onPress={() => router.push('/targets')} />

      {/* The day by meal: each meal's part of the calories and of each macro. */}
      <DayByMeal eaten={eaten} />

      <Row gap={space.sm}>
        <Chip label="Trends" icon="chart.xyaxis.line" onPress={() => router.push('/food-trends')} />
        <Chip label="Micronutrients" icon="pills.fill" onPress={() => router.push({ pathname: '/micros', params: { date } })} />
      </Row>

      {/* Adding food: scan first, search or type it in beside it */}
      <Row gap={space.sm}>
        <AddButton icon="barcode.viewfinder" label="Scan" main onPress={() => router.push({ pathname: '/scan', params: { date } })} />
        <AddButton icon="magnifyingglass" label="Search" onPress={() => router.push({ pathname: '/food-search', params: { date } })} />
        <AddButton icon="square.and.pencil" label="Create" onPress={() => router.push({ pathname: '/food-new', params: { date } })} />
      </Row>
      {/* The foods typed in by hand: change or delete them. */}
      {Object.values(s.foods).some((f) => f.custom || f.id.startsWith('custom-')) && (
        <Press onPress={() => router.push({ pathname: '/my-foods', params: { date } })} haptic={false}>
          <Row gap={6} style={{ justifyContent: 'center' }}>
            <Icon name="books.vertical.fill" size={13} color={colors.cyan} />
            <T v="label" color={colors.cyan}>My foods · {Object.values(s.foods).filter((f) => f.custom || f.id.startsWith('custom-')).length}</T>
          </Row>
        </Press>
      )}

      {/* Saved meals: log one in one go, or make one from this day's foods. */}
      {(entries.length > 0 || s.savedMeals.length > 0) && (
        <Section title="Meals">
          <InnerSlider>
            <View style={{ width: space.sm }} />
            {entries.length > 0 && <Chip icon="plus" label="Create meal" onPress={() => router.push({ pathname: '/meal-new', params: { date } })} />}
            {[...s.savedMeals].sort((a, b) => b.lastUsed.localeCompare(a.lastUsed)).map((m) => (
              <Chip key={m.id} icon="takeoutbag.and.cup.and.straw" label={`${m.name} · ${mealTotal(m.items).kcal} kcal`} onPress={() => router.push({ pathname: '/meal/[id]', params: { id: m.id, date } })} />
            ))}
            <View style={{ width: space.sm }} />
          </InnerSlider>
        </Section>
      )}

      {recent.length > 0 && (
        <Section title="Quick add">
          <InnerSlider>
            <View style={{ width: space.sm }} />
            {recent.map((f) => (
              <Press key={f.id} onPress={() => router.push({ pathname: '/food/[id]', params: { id: f.id, date } })} style={{ width: 104, gap: 6 }}>
                <Box style={{ width: 104, height: 104, borderRadius: radius.md, backgroundColor: f.image ? '#F3F5F9' : colors.surface2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {f.image ? <Image source={f.image} style={{ width: 104, height: 104 }} contentFit="contain" cachePolicy="disk" /> : <Icon name="fork.knife" size={26} color={colors.dim} />}
                  {f.favorite && <View style={{ position: 'absolute', top: 6, right: 6 }}><Icon name="star.fill" size={12} color={colors.amber} /></View>}
                </Box>
                <T v="label" numberOfLines={2}>{f.name}</T>
              </Press>
            ))}
            <View style={{ width: space.sm }} />
          </InnerSlider>
        </Section>
      )}

      {MEALS.map((m) => {
        const list = entries.filter((e) => e.meal === m.value);
        const share = shares.find((x) => x.meal === m.value)!;
        const kcal = Math.round(share.n.kcal);
        const pct = dayPct[MEALS.indexOf(m)];
        const e3 = macroEnergy(share.n);
        return (
          <View key={m.value} style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 4 }}>
              <Row gap={8}><View style={{ width: 9, height: 9, borderRadius: 1, backgroundColor: mealTint[m.value] }} /><T v="caption" color={colors.faint}>{m.label}</T></Row>
              {kcal > 0 && (
                <View style={{ alignItems: 'flex-end' }}>
                  <T v="label" style={type.num}>{kcal} kcal</T>
                  <T v="footnote" color={colors.faint} style={type.num}>{pct}% of the day</T>
                </View>
              )}
            </Row>
            <Card style={{ padding: list.length ? space.sm : space.md, gap: 0 }}>
              {kcal > 0 && (
                <View style={{ paddingHorizontal: space.sm, paddingTop: space.xs, paddingBottom: space.sm, gap: 6, borderBottomWidth: 1, borderBottomColor: colors.hairline, marginBottom: space.xs }} accessibilityLabel={`${m.label}: ${Math.round(share.n.protein)} g protein, ${Math.round(share.n.carbs)} g carbs, ${Math.round(share.n.fat)} g fat`}>
                  <View style={{ flexDirection: 'row', gap: 2, height: 6 }}>
                    {([['p', e3.protein, colors.protein], ['c', e3.carbs, colors.carbs], ['f', e3.fat, colors.fat]] as const).filter(([, v]) => v > 0).map(([k, v, c]) => <Box key={k} style={{ flex: v, backgroundColor: c, borderRadius: radius.sm }} />)}
                  </View>
                  <Row gap={space.md}>
                    <T v="footnote" color={colors.dim}><T v="footnote" style={[type.num, { fontWeight: '600' }]}>{Math.round(share.n.protein)} g</T> protein</T>
                    <T v="footnote" color={colors.dim}><T v="footnote" style={[type.num, { fontWeight: '600' }]}>{Math.round(share.n.carbs)} g</T> carbs</T>
                    <T v="footnote" color={colors.dim}><T v="footnote" style={[type.num, { fontWeight: '600' }]}>{Math.round(share.n.fat)} g</T> fat</T>
                  </Row>
                </View>
              )}
              {blocks(list).map((b) => (
                <Animated.View key={b.kind === 'meal' ? b.key : b.entry.id} entering={reduced ? undefined : FadeIn.duration(200)} layout={reduced ? undefined : LinearTransition.duration(200)}>
                  {b.kind === 'food' ? (
                    <EntryRow e={b.entry} onPress={() => router.push({ pathname: '/food/[id]', params: { id: b.entry.foodId, entry: b.entry.id } })} />
                  ) : (
                    <MealBlock
                      name={b.name} entries={b.entries} planned={b.entries.some((e) => isPlanned(e))}
                      onFood={(e) => router.push({ pathname: '/food/[id]', params: { id: e.foodId, entry: e.id } })}
                      onTime={() => router.push({ pathname: '/meal/[id]', params: { id: mealIdOf(b.name), group: b.key, when: '1' } })}
                      onAmounts={() => router.push({ pathname: '/meal/[id]', params: { id: mealIdOf(b.name), group: b.key } })}
                      onRemove={() => { const all = s.entries.filter((e) => e.date === date && blockKey(e) === b.key); confirmRemove(`Remove ${b.name}?`, `Its ${all.length} food${all.length === 1 ? '' : 's'} leave the day. The saved meal stays.`, 'Remove', () => s.deleteEntries(all.map((e) => e.id))); }}
                    />
                  )}
                </Animated.View>
              ))}
              {/* Always there, also once the meal has foods: adds to this meal (and makes it the one new foods go to). */}
              <Row style={{ paddingHorizontal: list.length ? space.sm : 0, paddingTop: list.length ? space.xs : 0, paddingBottom: list.length ? space.xs : 0 }}>
                <Press onPress={() => router.push({ pathname: '/food-search', params: { date, meal: m.value } })} haptic={false} style={{ flex: 1 }} label={`Add to ${m.label}`}>
                  <Row gap={space.sm}><Icon name="plus" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>Add to {m.label}</T></Row>
                </Press>
                <Press onPress={() => router.push({ pathname: '/scan', params: { date, meal: m.value } })} hitSlop={8} label={`Scan for ${m.label}`}>
                  <Icon name="barcode.viewfinder" size={16} color={colors.dim} />
                </Press>
              </Row>
            </Card>
          </View>
        );
      })}
      <T v="caption" color={colors.faint} style={{ textAlign: 'center', textTransform: 'none' }}>Food data from Open Food Facts (ODbL)</T>
      </Animated.View>
    </Screen>
    <DayFlash date={date} />
    </View>
    </GestureDetector>
  );
}

function EntryRow({ e, onPress }: { e: FoodEntry; onPress: () => void }) {
  const planned = isPlanned(e);
  return (
    <Press onPress={onPress} haptic={false} style={planned ? { opacity: 0.6 } : undefined}>
      <Row style={{ padding: space.sm }}>
        <Box style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: e.image ? '#F3F5F9' : colors.surface2, overflow: 'hidden' }}>
          {e.image ? <Image source={e.image} style={{ flex: 1 }} contentFit="contain" cachePolicy="disk" /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(colors.cyan, 0.15) }}><Icon name="fork.knife" size={16} color={colors.cyan} /></View>}
        </Box>
        <View style={{ flex: 1 }}>
          <T v="headline" numberOfLines={1}>{e.name}</T>
          <T v="label" color={planned ? colors.amber : colors.dim} numberOfLines={1}>{[planned ? `Planned ${e.time}` : e.time, e.from ?? e.brand, `${Math.round(e.amount)} ${e.basis}`].filter(Boolean).join(' · ')}</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="headline" style={type.num}>{e.nutrients.kcal}</T>
          <T v="caption" color={colors.faint}>kcal</T>
        </View>
      </Row>
    </Press>
  );
}

function AddButton({ icon, label, onPress, main }: { icon: IconName; label: string; onPress: () => void; main?: boolean }) {
  return (
    <Press onPress={onPress} label={label} style={{
      flex: main ? 1.25 : 1, height: 52, borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
      backgroundColor: main ? colors.cyan : colors.surface2, borderWidth: main ? 0 : 1, borderColor: colors.hairline,
    }}>
      <Icon name={icon} size={main ? 19 : 16} color={main ? colors.black : colors.cyan} />
      <T v="headline" color={main ? colors.black : colors.text}>{label}</T>
    </Press>
  );
}
