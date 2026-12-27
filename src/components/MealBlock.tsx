// One log of a saved meal on the Food tab: a single block with the meal's name, time, number of foods and
// calories. Tap to open the list of its foods (each still opens on its own); from there change its time or
// amounts, or remove the whole meal. Swiping the block left removes it too (after a question).
import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import type { FoodEntry } from '../domain/types';
import { alpha, colors, mealTint, radius, space, type } from '../theme';
import { Icon } from './Icon';
import { SwipeOpen } from './SwipeOpen';
import { Box } from './Panel';
import { Chip, Press, Row, T } from './ui';

function Thumb({ e, size }: { e: FoodEntry; size: number }) {
  return (
    <Box style={{ width: size, height: size, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: e.image ? '#F3F5F9' : '#2A1311', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface2 }}>
      {e.image ? <Image source={e.image} style={{ width: size, height: size }} contentFit="contain" cachePolicy="disk" /> : <Icon name="fork.knife" size={size * 0.4} color={colors.cyan} />}
    </Box>
  );
}

export function MealBlock({ name, entries, planned, onFood, onTime, onAmounts, onRemove }: {
  name: string; entries: FoodEntry[]; planned: boolean;
  onFood: (e: FoodEntry) => void; onTime: () => void; onAmounts: () => void; onRemove: () => void;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const kcal = entries.reduce((n, e) => n + e.nutrients.kcal, 0);
  const time = entries[0]?.time ?? '';
  // Two foods: both pictures; more: one picture and a count, so the name keeps the room on a small phone.
  const shown = entries.slice(0, entries.length > 2 ? 1 : 2);
  return (
    <SwipeOpen onOpen={onRemove} icon="trash" tint={colors.red}>
      <Box style={{ marginHorizontal: space.xs, marginVertical: space.xs, borderRadius: radius.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: alpha(mealTint.lunch, 0.28), overflow: 'hidden', opacity: planned ? 0.6 : 1 }}>
        <Press onPress={() => setOpen(!open)} haptic={false} label={`${name}, ${entries.length} foods, ${kcal} kcal. ${open ? 'Close' : 'Open'}`}>
          <Row gap={space.md} style={{ padding: space.sm + 2 }}>
            <Row>
              {shown.map((e, i) => <View key={e.id} style={{ marginLeft: i ? -12 : 0 }}><Thumb e={e} size={32} /></View>)}
              {entries.length > 2 && (
                <Box style={{ marginLeft: -12, width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.surface3, borderWidth: 2, borderColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <T style={[type.num, { fontSize: 11, fontWeight: '700' }]} color={colors.dim}>+{entries.length - 1}</T>
                </Box>
              )}
            </Row>
            <View style={{ flex: 1 }}>
              <Row gap={4}><Icon name="takeoutbag.and.cup.and.straw" size={10} color={mealTint.lunch} /><T style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.3 }} color={mealTint.lunch}>MEAL</T></Row>
              <T v="headline" numberOfLines={2}>{name}</T>
              <T v="footnote" color={planned ? colors.amber : colors.dim} numberOfLines={1}>{[planned ? `Planned ${time}` : time, `${entries.length} food${entries.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T v="headline" style={type.num}>{kcal}</T>
              <T v="caption" color={colors.faint}>kcal</T>
            </View>
            <Icon name={open ? 'chevron.up' : 'chevron.down'} size={13} color={colors.faint} />
          </Row>
        </Press>
        {open && (
          <Animated.View entering={reduced ? undefined : FadeIn.duration(180)}>
            {entries.map((e) => (
              <Press key={e.id} onPress={() => onFood(e)} haptic={false} label={`${e.name}, ${Math.round(e.amount)} ${e.basis}, ${e.nutrients.kcal} kcal`}>
                <Row gap={space.sm} style={{ paddingVertical: 6, paddingLeft: space.md, paddingRight: space.md }}>
                  <View style={{ position: 'absolute', left: space.md + 14, top: 0, bottom: 0, width: 1, backgroundColor: alpha(mealTint.lunch, 0.3) }} />
                  <Thumb e={e} size={30} />
                  <View style={{ flex: 1 }}>
                    <T v="callout" numberOfLines={1}>{e.name}</T>
                    <T v="footnote" color={colors.dim} style={type.num}>{Math.round(e.amount)} {e.basis}</T>
                  </View>
                  <T v="footnote" color={colors.dim} style={type.num}>{e.nutrients.kcal}</T>
                </Row>
              </Press>
            ))}
            <Row gap={space.sm} style={{ padding: space.sm + 2, borderTopWidth: 1, borderTopColor: colors.hairline, flexWrap: 'wrap' }}>
              <Chip icon="clock" label={time || 'Time'} onPress={onTime} />
              <Chip icon="pencil" label="Amounts" onPress={onAmounts} />
              <View style={{ flex: 1 }} />
              <Press onPress={onRemove} haptic={false} label={`Remove ${name}`} style={{ height: 32, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: alpha(colors.red, 0.12), flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="trash" size={13} color={colors.red} />
                <T v="label" color={colors.red}>Remove meal</T>
              </Press>
            </Row>
          </Animated.View>
        )}
      </Box>
    </SwipeOpen>
  );
}
