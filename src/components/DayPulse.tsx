// The top of Today, at a glance. One card: the calories left (or over) large, and protein, carbs and fat as
// three gauges filling toward their goals. Readiness is a small button beside the greeting: its word only
// (domain/readiness.ts and the fatigue signals, no made-up score); the details are on its own screen.
import { View } from 'react-native';

import type { Readiness } from '../domain/readiness';
import { alpha, colors, radius, space, type } from '../theme';
import { Icon } from './Icon';
import { Box } from './Panel';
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
      <View style={{ flex: 1, minWidth: 0, justifyContent: 'space-between' }}>
        <T v="caption" color={colors.faint}>{over ? 'Over today' : 'Left today'}</T>
        <View>
          <T style={[type.num, { fontSize: 44, lineHeight: 48, fontWeight: '800', letterSpacing: -1, color: over ? colors.amber : colors.lime }]} numberOfLines={1}>
            {Math.abs(left).toLocaleString()}
          </T>
          <T v="footnote" color={colors.dim} style={type.num}>kcal · {Math.round(kcal).toLocaleString()} of {kcalGoal.toLocaleString()}</T>
        </View>
      </View>
      <Row gap={space.md} style={{ alignItems: 'flex-end' }}>
        {items.map(([k, v, t, c]) => <Gauge key={k} label={k[0]} value={v} goal={t} color={c} />)}
      </Row>
    </Press>
  );
}

/** A tall capsule filling toward the goal, the grams under it, the macro's letter on top. Past the goal it is full and ringed. */
function Gauge({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  const share = goal > 0 ? value / goal : 0;
  return (
    <View style={{ alignItems: 'center', gap: 5 }}>
      <T style={[type.num, { fontSize: 11, fontWeight: '800', color }]}>{label}</T>
      <Box style={[styles.capsule, share >= 1 && { borderColor: color }]}>
        <Box style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${Math.min(1, share) * 100}%`, borderRadius: radius.md, backgroundColor: color }} />
      </Box>
      <T style={[type.num, { fontSize: 13, fontWeight: '700', color: colors.text }]}>{Math.round(value)}</T>
      <T style={[type.num, { fontSize: 10, color: colors.faint, marginTop: -4 }]}>/{goal}</T>
    </View>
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
  card: { flexDirection: 'row' as const, gap: space.lg, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: alpha('#FFFFFF', 0.08) },
  capsule: { width: 14, height: 64, borderRadius: radius.md, backgroundColor: colors.surface3, overflow: 'hidden' as const, borderWidth: 1, borderColor: 'transparent' },
  pill: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 12, height: 32, borderRadius: radius.md, borderWidth: 1 },
};
