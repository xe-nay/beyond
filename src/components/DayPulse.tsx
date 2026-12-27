// The top of Today, at a glance. One card: the calories left (or over) large, and protein, carbs and fat as
// three rows of blades filling toward their goals. Readiness is a small button under the title: its word only
// (domain/readiness.ts and the fatigue signals, no made-up score); the details are on its own screen.
import { View } from 'react-native';

import type { Readiness } from '../domain/readiness';
import { alpha, colors, radius, space, type } from '../theme';
import { Blades } from './Blades';
import { Chrome } from './Chrome';
import { Icon } from './Icon';
import { Press, Row, T } from './ui';

export function FuelCard({ kcal, kcalGoal, macros, onPress }: {
  kcal: number; kcalGoal: number; macros: { protein: number; carbs: number; fat: number; goals: { protein: number; carbs: number; fat: number } }; onPress: () => void;
}) {
  const left = Math.round(kcalGoal - kcal);
  const over = left < 0;
  const g = macros.goals;
  const items: [string, number, number, string][] = [
    ['Protein', macros.protein, g.protein, colors.protein],
    ['Carbs', macros.carbs, g.carbs, colors.carbs],
    ['Fat', macros.fat, g.fat, colors.fat],
  ];
  return (
    <Press onPress={onPress} label={`${Math.abs(left)} kcal ${over ? 'over' : 'left'}. ${items.map(([k, v, t]) => `${k} ${Math.round(v)} of ${t} grams`).join(', ')}`} style={styles.card}>
      <View style={{ flexShrink: 1 }}>
        <T v="footnote" color={colors.dim} style={{ fontWeight: '600' }}>{over ? 'Over today' : 'Left today'}</T>
        {over ? <T style={[styles.big, { color: colors.amber }]} numberOfLines={1}>{Math.abs(left).toLocaleString('en')}</T> : <Chrome numberOfLines={1} style={styles.big}>{left.toLocaleString('en')}</Chrome>}
        <T v="footnote" color={colors.dim} style={type.num}>kcal of {kcalGoal.toLocaleString('en')}</T>
      </View>
      <View style={{ flex: 1, gap: 10 }}>
        {items.map(([k, v, t, c]) => (
          <Row key={k} gap={space.sm}>
            <T style={[type.num, { width: 14, fontSize: 14, fontWeight: '700' }]}>{k[0]}</T>
            <Blades n={10} share={t > 0 ? v / t : 0} color={c === colors.carbs ? undefined : c} style={{ flex: 1 }} />
            <T style={[type.num, { minWidth: 30, textAlign: 'right', fontSize: 15, fontWeight: '700' }]}>{Math.round(v)}</T>
          </Row>
        ))}
      </View>
    </Press>
  );
}

/** Readiness as a small button: its word and a dot in its tone; opens the readiness screen. */
export function ReadyButton({ ready, status, checkedIn, onPress }: { ready: Readiness; status: string; checkedIn: boolean; onPress: () => void }) {
  const word = ready.headline ?? (checkedIn ? status : 'Check in');
  const tone = ready.headline ? colors.amber : !checkedIn ? colors.cyan : status === 'Ready' ? colors.lime : status === 'Watch' || status === 'Ease off' ? colors.amber : colors.dim;
  return (
    <Press onPress={onPress} label={`Readiness: ${word}`} hitSlop={6} style={[styles.pill, { borderColor: alpha(tone, 0.45), backgroundColor: alpha(tone, 0.1) }]}>
      <Icon name="gauge.with.dots.needle.67percent" size={13} color={tone} />
      <T v="footnote" color={tone} style={{ fontWeight: '700' }} numberOfLines={1}>{word}</T>
    </Press>
  );
}

const styles = {
  card: { flexDirection: 'row' as const, gap: space.lg, padding: space.lg, alignItems: 'center' as const, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: alpha('#FFFFFF', 0.08) },
  big: { ...type.num, fontSize: 46, lineHeight: 50, fontWeight: '700' as const, letterSpacing: -1 },
  pill: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 12, height: 32, borderRadius: radius.md, borderWidth: 1 },
};
