import { Image } from 'expo-image';import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { confirmRemove } from '../src/confirm';
import { Icon } from '../src/components/Icon';
import { Box, Field } from '../src/components/Panel';
import { Press, Row, T } from '../src/components/ui';
import { useStore } from '../src/store';
import { colors, radius, space, type } from '../src/theme';

/**
 * The foods typed in by hand (Create food): log one, change its label values, or delete it. Meals
 * already logged keep their own name and nutrients, so deleting a food changes no past day.
 */
export default function MyFoods() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const router = useRouter();
  const reduced = useReducedMotion();
  const s = useStore();
  const [q, setQ] = useState('');
  const mine = Object.values(s.foods)
    .filter((f) => f.custom || f.id.startsWith('custom-'))
    .filter((f) => !q.trim() || `${f.name} ${f.brand ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 2 }}>
        <T v="title">My foods</T>
        <T v="footnote" color={colors.dim}>Foods you created. Tap one to log it; edit or delete it here. Past meals keep their values.</T>
      </View>
      <Field value={q} onChangeText={setQ} placeholder="Search my foods" placeholderTextColor={colors.faint}
        style={{ paddingVertical: 11, borderRadius: radius.md, backgroundColor: colors.surface2, color: colors.text, paddingHorizontal: space.md, fontSize: 16 }} />
      {!mine.length && <T v="callout" color={colors.dim}>{q ? 'No food matches.' : 'Nothing yet: foods you create appear here.'}</T>}
      {mine.map((f) => (
        <Animated.View key={f.id} layout={reduced ? undefined : LinearTransition.duration(200)} exiting={reduced ? undefined : FadeOut.duration(150)}>
          <Row gap={space.md} style={{ padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: colors.hairline }}>
            <Press onPress={() => router.push({ pathname: '/food/[id]', params: { id: f.id, date: date ?? '' } })} haptic={false} style={{ flex: 1 }} label={`Log ${f.name}`}>
              <Row gap={space.md}>
                <Box style={{ width: 40, height: 40, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: f.image ? '#F3F5F9' : colors.surface2 }}>
                  {f.image ? <Image source={f.image} style={{ width: 40, height: 40 }} contentFit="contain" /> : <Icon name="fork.knife" size={15} color={colors.dim} />}
                </Box>
                <View style={{ flex: 1 }}>
                  <T v="headline" numberOfLines={1}>{f.name}</T>
                  <T v="footnote" color={colors.dim} style={type.num} numberOfLines={1}>
                    {f.brand ? `${f.brand} · ` : ''}{Math.round(f.per100.kcal)} kcal · P {f.per100.protein} · C {f.per100.carbs} · F {f.per100.fat} per 100 {f.basis}
                  </T>
                </View>
              </Row>
            </Press>
            <Press onPress={() => router.push({ pathname: '/food-new', params: { edit: f.id } })} hitSlop={8} label={`Edit ${f.name}`}><Icon name="pencil" size={15} color={colors.cyan} /></Press>
            <Press onPress={() => confirmRemove(`Delete ${f.name}?`, 'It leaves My foods and search. Meals already logged with it stay as they are.', 'Delete', () => s.deleteFood(f.id))} hitSlop={8} label={`Delete ${f.name}`}>
              <Icon name="trash" size={15} color={colors.faint} />
            </Press>
          </Row>
        </Animated.View>
      ))}
    </ScrollView>
  );
}
