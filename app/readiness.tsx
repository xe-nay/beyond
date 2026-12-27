import { useRouter } from 'expo-router';import { ScrollView, StyleSheet } from 'react-native';

import { Box } from '../src/components/Panel';
import { Button, Card, Row, T } from '../src/components/ui';
import { readiness } from '../src/domain/readiness';
import { today, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

function Column({ title, items, tint, empty }: { title: string; items: string[]; tint: string; empty: string }) {
  return (
    <Box style={[styles.col, { borderTopColor: tint }]}>
      <T v="caption" color={tint}>{title}</T>
      {items.length ? items.map((x) => <T key={x} v="footnote">{x}</T>) : <T v="footnote" color={colors.faint}>{empty}</T>}
    </Box>
  );
}

/**
 * Readiness: what you said, what your workouts show, what is not known, and the decision to make at the
 * warm-up (or, with new or sharp pain, to stop what provokes it). Never a percentage.
 */
export default function Readiness() {
  const router = useRouter();
  const s = useStore();
  const r = readiness(s.checks, s.sessions, today());
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
      <Card style={[{ gap: space.sm }, r.decision === 'stop' ? { borderWidth: 1, borderColor: colors.amber } : { backgroundColor: alpha(colors.cyan, 0.1) }]}>
        <T v="caption" color={r.decision === 'stop' ? colors.amber : colors.cyan}>{r.decision === 'stop' ? 'Pain first' : 'Today'}</T>
        <T v="title3">{r.decision === 'stop' ? 'Stop what brings the pain on' : 'Decide at the warm-up'}</T>
        <T v="footnote" color={colors.dim}>{r.text}</T>
      </Card>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <Column title="You said" items={r.reported} tint={colors.cyan} empty="Nothing today" />
        <Column title="Workouts show" items={r.observed} tint={colors.lime} empty="Nothing recent" />
        <Column title="Not known" items={r.unknown} tint={colors.steel} empty="—" />
      </Row>
      <Button kind="secondary" icon="checkmark" title={s.checks.some((c) => c.date === today()) ? 'Change today’s check-in' : 'Check in'} onPress={() => router.push('/check-in')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  col: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md, gap: 6, borderTopWidth: 2 },
});
