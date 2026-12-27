import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { G, Line } from 'react-native-svg';

import { byId } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Mark, Words } from '../src/components/Charts';
import { Box } from '../src/components/Panel';
import { Button, Card, Press, Row, T } from '../src/components/ui';
import { REGION_NAMES } from '../src/domain/calc';
import { addDays } from '../src/domain/dates';
import { applyOption, options, preview, spanOf, timeline, type Option } from '../src/domain/reschedule';
import type { Muscle } from '../src/domain/taxonomy';
import { dayLabel } from '../src/meals';
import { busyDates, programSessions } from '../src/schedule';
import { today, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
type Row_ = ReturnType<typeof preview>[number];

/** Per region: planned before (grey) → after (coloured), what is done drawn in lime from zero. */
function Slope({ rows, width }: { rows: Row_[]; width: number }) {
  const max = Math.max(4, ...rows.flatMap((r) => [r.done + r.before, r.projected]));
  const X = (v: number) => 104 + (v / max) * (width - 160);
  return (
    <Svg width={width} height={rows.length * 30 + 10} accessibilityLabel={rows.map((r) => `${REGION_NAMES[r.region]}: ${r.done} done, ${r.done + r.before} planned before, ${r.projected} after`).join('; ')}>
      {rows.map((r, i) => {
        const y = 18 + i * 30;
        const was = r.done + r.before;
        const c = r.projected < was ? colors.amber : colors.cyan;
        return (
          <G key={r.region}>
            <Words x={0} y={y + 4} fill={colors.text} fontSize={13}>{REGION_NAMES[r.region]}</Words>
            {r.done > 0 && <Line x1={X(0)} x2={X(r.done)} y1={y} y2={y} stroke={colors.lime} strokeOpacity={0.6} strokeWidth={7} />}
            <Line x1={X(was)} x2={X(r.projected)} y1={y} y2={y} stroke={c} strokeWidth={3} />
            <Mark x={X(was)} y={y} r={5.5} fill={colors.surface} stroke={colors.steel} strokeWidth={2} />
            <Mark x={X(r.projected)} y={y} r={5.5} fill={c} />
            <Words x={X(Math.max(was, r.projected)) + 12} y={y + 4} fill={was === r.projected ? colors.dim : c} fontSize={12} fontWeight="700">{was === r.projected ? r.projected : `${was} → ${r.projected}`}</Words>
          </G>
        );
      })}
    </Svg>
  );
}

/**
 * A missed workout: the options (move, merge the priority work, keep the calendar) with what each gives up,
 * a preview (minutes per day, sets done and planned before → after), and nothing changes until Apply.
 */
export default function Reschedule() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const date = today();
  // The weeks as they were when this screen opened, program workouts included as workouts of their dates
  // (not stored until a change touches one). Apply checks nothing changed since, else it refuses.
  const [seen] = useState(() => [...s.sessions, ...programSessions(s, today(), addDays(today(), 13), today())]);
  const missed = seen.find((x) => x.id === id);
  const opts = useMemo(() => {
    if (!missed) return [];
    const end = addDays(date, 13);
    const cardio = new Set(s.cardio.filter((c) => !c.completed && c.plan && c.date >= date && c.date <= end).map((c) => c.date));
    const avail = { weekdays: s.profile.availability?.weekdays ?? [0, 1, 2, 3, 4, 5, 6], maxMinutes: s.profile.availability?.maxMinutes ?? 120, restDays: s.restDays, busy: busyDates(s, date, end, date), cardio };
    return options(missed, seen, date, byId, avail, (s.profile.priorityMuscles ?? []) as Muscle[]);
  }, [missed, seen]);
  const [pick, setPick] = useState<Option | null>(opts.find((o) => o.feasible) ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  if (!missed) return <View style={{ flex: 1, padding: space.xxl, justifyContent: 'center' }}><T v="footnote" color={colors.dim}>This workout is no longer missed.</T></View>;
  const span = spanOf(missed, pick);
  const after = pick ? applyOption(seen, pick, 'preview') : seen;
  const rows = preview(seen, after, span, byId).slice(0, 8);
  const days = timeline(after, span);

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 100 }}>
      <T v="title">{missed.name} was missed</T>
      <T v="footnote" color={colors.dim}>{dayLabel(missed.date)} · nothing is owed: pick what suits the rest of your week, or keep it as it is. Workouts you have done never change.</T>
      {opts.map((o) => (
        <Press key={o.kind} onPress={o.feasible ? () => setPick(o) : undefined} style={[styles.option, !o.feasible && { backgroundColor: 'transparent', borderColor: colors.hairline }, pick?.kind === o.kind && { borderColor: colors.cyan }]} label={o.title}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="headline" color={o.feasible ? undefined : colors.dim}>{o.title.replace(/\d{4}-\d{2}-\d{2}/, (d) => dayLabel(d))}</T>
            {o === opts.find((x) => x.feasible && x.kind !== 'skip') && <T v="caption" color={colors.lime}>Suggested</T>}
          </Row>
          {!o.feasible && <T v="footnote" color={colors.faint}>{o.why}</T>}
          {o.tradeoffs.map((t) => <T key={t} v="footnote" color={colors.amber}>· {t}</T>)}
        </Press>
      ))}
      {pick && (
        <Card style={{ gap: space.sm }}>
          <T v="caption" color={colors.dim}>Days · {dayLabel(span.from)} to {dayLabel(span.to)}</T>
          <View style={styles.days}>
            {days.map((d, i) => (
              <Box key={d.date} style={[styles.day, d.done && { backgroundColor: alpha(colors.lime, 0.14) }, d.missed && { borderColor: colors.amber, borderWidth: 1.5 }, s.restDays.includes(d.date) && { opacity: 0.5 }]} accessible accessibilityLabel={`${dayLabel(d.date)}: ${d.done ? 'done' : d.missed ? 'missed' : d.minutes ? `${d.minutes} minutes planned` : 'nothing planned'}`}>
                <T v="footnote" color={colors.faint}>{DAYS[i % 7]}</T>
                <T v="footnote" color={d.done ? colors.lime : d.missed ? colors.amber : d.minutes ? colors.text : colors.faint}>{d.done ? '✓' : d.missed ? '✕' : d.minutes ? `${d.minutes}′` : '·'}</T>
              </Box>
            ))}
          </View>
          <T v="caption" color={colors.dim}>Direct sets · done, planned before → after</T>
          <Slope rows={rows} width={width - space.lg * 4} />
          {pick.changes.map((c, i) => (
            <Row key={i} gap={space.sm}>
              <T v="label" color={c.kind === 'missed' ? colors.amber : colors.cyan} style={{ width: 16 }}>{c.kind === 'missed' ? '−' : c.kind === 'move' ? '→' : '+'}</T>
              <T v="label" style={{ flex: 1 }}>
                {c.kind === 'missed' ? `${missed.name} marked missed (kept in your history)` : c.kind === 'move' ? `${missed.name} to ${dayLabel(c.to)}` : `${c.exercises.map((p) => byId[p.exerciseId]?.name ?? p.exerciseId).join(', ')} into ${dayLabel(c.date)}`}
              </T>
            </Row>
          ))}
          {problem && <T v="footnote" color={colors.amber}>{problem}</T>}
          <Row gap={space.sm}>
            <Button small kind="secondary" title="Cancel" onPress={() => router.back()} style={{ flex: 1 }} />
            <Button small kind="lime" icon="checkmark" title="Apply" style={{ flex: 1.4 }} onPress={() => {
              if (s.applyReschedule(pick, seen)) router.back();
              else setProblem('A workout changed or was planned meanwhile: nothing was applied. Open this again to see the week as it is now.');
            }} />
          </Row>
          <Row gap={6}><Icon name="arrow.counterclockwise" size={12} color={colors.faint} /><T v="footnote" color={colors.faint}>Undo stays possible until one of these workouts starts.</T></Row>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  day: { width: '12.4%', minHeight: 52, borderRadius: radius.sm, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', gap: 2 },
  option: { backgroundColor: colors.surface2, borderRadius: radius.lg, padding: space.lg, gap: 4, borderWidth: 1.5, borderColor: 'transparent' },
});
