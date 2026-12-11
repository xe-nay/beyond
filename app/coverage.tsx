import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { exercises } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Card, Chip, Press, Row, Segmented, T } from '../src/components/ui';
import { REGION_NAMES } from '../src/domain/calc';
import { coverage, EVIDENCE, fractional, MUSCLES, muscleMap, weekOf, type Muscle } from '../src/domain/taxonomy';
import type { Region } from '../src/domain/types';
import { today, useStore } from '../src/store';
import { alpha, colors, radius, space, type } from '../src/theme';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const byId = Object.fromEntries(exercises.map((e) => [e.id, e]));

/**
 * Sets per muscle for a week: worked directly or as a helper, done or planned, with the finer regions
 * (upper and lower chest, triceps heads...) under each group, and a day-by-day grid. Estimates from how
 * each exercise is mapped, not measurements of growth.
 */
export default function Coverage() {
  const s = useStore();
  const [shift, setShift] = useState(0);
  const [mode, setMode] = useState<'actual' | 'planned' | 'remaining'>('actual');
  const [w, setW] = useState<0 | 0.5 | 1>(0.5);
  const [open, setOpen] = useState<Region | null>(null);
  const week = useMemo(() => {
    const d = new Date(`${today()}T12:00:00`);
    d.setDate(d.getDate() + shift * 7);
    return weekOf(today(d));
  }, [shift]);
  const c = useMemo(() => coverage(s.sessions, s.cardio, week.from, week.to, byId, mode), [s.sessions, s.cardio, week, mode]);
  // Done is read against the whole week's plan (same counting), so a region shows "done of planned".
  const plan = useMemo(() => (mode === 'actual' ? coverage(s.sessions, s.cardio, week.from, week.to, byId, 'planned') : null), [s.sessions, s.cardio, week, mode]);
  const regions = (Object.keys(c.byRegion) as Region[]).sort((a, b) => fractional(c.byRegion[b], w) - fractional(c.byRegion[a], w));
  const max = Math.max(1, ...regions.map((r) => c.byRegion[r]!.direct + c.byRegion[r]!.secondary));
  const label = shift === 0 ? 'This week' : shift === -1 ? 'Last week' : shift === 1 ? 'Next week' : `Week of ${new Date(`${week.from}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  // Which exercises fed a group this week, for the opened row.
  const feeders = (r: Region) => {
    const n = new Map<string, number>();
    for (const x of s.sessions) {
      if (x.date < week.from || x.date > week.to) continue;
      const items = mode === 'actual' ? x.sets.filter((y) => !y.warmup && !y.technique).map((y) => y.exerciseId)
        : mode === 'remaining' && (x.finishedAt || x.startedAt || x.sets.length) ? [] : (x.base ?? x.plan).flatMap((p) => Array(p.sets).fill(p.exerciseId));
      for (const id of items) if (muscleMap(byId[id])?.roles.some((q) => q.role !== 'stabilizer' && MUSCLES[q.muscle].parent === r)) n.set(id, (n.get(id) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <View style={{ gap: 2 }}>
        <T v="title">Muscle coverage</T>
        <T v="footnote" color={colors.dim}>Working sets per muscle. Estimates from how each exercise is mapped, not a measure of growth.</T>
      </View>

      <Row style={{ justifyContent: 'space-between' }}>
        <Press onPress={() => setShift(shift - 1)} hitSlop={10} label="Week before"><Icon name="chevron.left" size={16} color={colors.dim} /></Press>
        <T v="headline">{label}</T>
        <Press onPress={() => setShift(shift + 1)} hitSlop={10} label="Week after"><Icon name="chevron.right" size={16} color={colors.dim} /></Press>
      </Row>
      <Segmented<'actual' | 'planned' | 'remaining'> value={mode} onChange={setMode} options={[{ value: 'actual', label: 'Done' }, { value: 'planned', label: 'Full plan' }, { value: 'remaining', label: 'Remaining' }]} />
      <T v="footnote" color={colors.faint}>
        {week.from} to {week.to} · {mode === 'actual' ? 'working sets logged (steps apart)' : mode === 'planned' ? 'every workout planned this week, done or not, as it was planned' : 'planned workouts not started yet'}
      </T>

      <Row gap={space.xl} style={styles.panel}>
        <Stat n={c.workingSets} label="working sets" />
        <Stat n={c.extensionSets} label="drops · mini-sets" />
        {mode === 'actual' && <Stat n={c.unrated} label="without RIR" />}
      </Row>

      <View style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="caption" color={colors.faint}>Helper sets count as</T>
          <Row gap={6}>{([0, 0.5, 1] as const).map((v) => <Chip key={v} label={v === 0 ? 'None' : v === 0.5 ? 'Half' : 'Full'} active={w === v} onPress={() => setW(v)} />)}</Row>
        </Row>
        {!regions.length && <T v="callout" color={colors.dim}>{mode === 'actual' ? 'Nothing logged this week.' : mode === 'planned' ? 'Nothing planned this week.' : 'Nothing left to do this week.'}</T>}
        <Card style={{ padding: space.sm, gap: 0 }}>
          {regions.map((r) => {
            const v = c.byRegion[r]!;
            const subs = (Object.keys(c.byMuscle) as Muscle[]).filter((m) => MUSCLES[m].parent === r);
            const isOpen = open === r;
            return (
              <View key={r}>
                <Press onPress={() => setOpen(isOpen ? null : r)} haptic={false} label={`${REGION_NAMES[r]}: ${v.direct} direct, ${v.secondary} as a helper`}>
                  <View style={{ padding: space.sm, gap: 6 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T v="headline">{REGION_NAMES[r]}</T>
                      <T v="headline" style={type.num}>{fractional(v, w)}<T v="footnote" color={colors.faint}> sets</T></T>
                    </Row>
                    <View style={styles.track}>
                      <View style={{ width: `${(v.direct / max) * 100}%`, backgroundColor: colors.cyan }} />
                      {/* Helper sets: filled as much as they count (half or full); with None, an outline only (shown, not counted). */}
                      <View style={{ width: `${(v.secondary / max) * 100}%`, backgroundColor: w ? alpha(colors.cyan, 0.3 * (w === 1 ? 1.4 : 1)) : 'transparent', borderWidth: w ? 0 : 1, borderColor: alpha(colors.cyan, 0.35), borderStyle: 'dashed' }} />
                    </View>
                    <T v="footnote" color={colors.dim} style={type.num}>{v.direct} direct · {v.secondary} as a helper{w === 0 ? ' (not counted)' : w === 0.5 ? ' (count half)' : ''}{v.extensions ? ` · ${v.extensions} steps apart` : ''}{plan ? ` · ${fractional(plan.byRegion[r], w)} planned` : ''}</T>
                  </View>
                </Press>
                {isOpen && (
                  <View style={{ paddingHorizontal: space.sm, paddingBottom: space.sm, gap: 4 }}>
                    {subs.map((m) => (
                      <Row key={m} style={{ justifyContent: 'space-between', paddingLeft: space.md }}>
                        <T v="label" color={colors.dim}>{MUSCLES[m].name}</T>
                        <T v="label" style={type.num}>{c.byMuscle[m]!.direct} · {c.byMuscle[m]!.secondary}{c.byMuscle[m]!.stabilizer ? <T v="footnote" color={colors.faint}> · held {c.byMuscle[m]!.stabilizer}</T> : null}</T>
                      </Row>
                    ))}
                    {feeders(r).slice(0, 6).map(([id, n]) => (
                      <T key={id} v="footnote" color={colors.faint} style={{ paddingLeft: space.md }}>{byId[id]?.name ?? id} · {n}</T>
                    ))}
                    {/* What the mapping of this group rests on: the checked studies, else joint actions. */}
                    {(() => {
                      const keys = [...new Set(feeders(r).flatMap(([id]) => muscleMap(byId[id])?.roles.filter((q) => MUSCLES[q.muscle].parent === r && q.evidence).map((q) => q.evidence!) ?? []))];
                      return (
                        <T v="footnote" color={colors.faint} style={{ paddingLeft: space.md, paddingTop: 4 }}>
                          {keys.length ? `Based on ${keys.map((k) => `${EVIDENCE[k].cite.split(',')[0]} (${EVIDENCE[k].measured === 'hypertrophy' ? 'growth study' : 'muscle activity'})`).join('; ')}; the rest from joint actions.` : 'From joint actions and the exercise list: low confidence.'}
                        </T>
                      );
                    })()}
                  </View>
                )}
              </View>
            );
          })}
        </Card>
      </View>

      {/* Day by day: which groups were worked directly (full) or as a helper (faint). */}
      {regions.length > 0 && (
        <View style={{ gap: space.sm }}>
          <T v="caption" color={colors.faint}>Day by day</T>
          <View style={styles.panel}>
            <Row gap={4}>
              <View style={{ flex: 1 }} />
              {DAYS.map((d, i) => <T key={i} v="caption" color={colors.faint} style={styles.dayHead}>{d}</T>)}
            </Row>
            {regions.map((r) => (
              <Row key={r} gap={4}>
                <T v="footnote" color={colors.dim} style={{ flex: 1 }} numberOfLines={1}>{REGION_NAMES[r]}</T>
                {(c.days[r] ?? [0, 0, 0, 0, 0, 0, 0]).map((v, i) => (
                  <View key={i} style={[styles.cell, v === 2 && { backgroundColor: colors.cyan }, v === 1 && { backgroundColor: alpha(colors.cyan, 0.3) }]} accessibilityLabel={`${DAYS[i]}: ${v === 2 ? 'direct' : v === 1 ? 'helper' : 'none'}`} />
                ))}
              </Row>
            ))}
            <Row gap={4}>
              <T v="footnote" color={colors.dim} style={{ flex: 1 }}>Cardio</T>
              {DAYS.map((_, i) => <View key={i} style={[styles.cell, c.cardioDays.includes(i) && { backgroundColor: alpha(colors.lime, 0.7) }]} />)}
            </Row>
            <Row gap={space.lg} style={{ marginTop: 4 }}>
              <Legend color={colors.cyan} text="Direct" />
              <Legend color={alpha(colors.cyan, 0.3)} text="Helper" />
              <Legend color={alpha(colors.lime, 0.7)} text="Cardio" />
            </Row>
            <T v="footnote" color={colors.faint}>Direct: the muscle moves the weight. Helper: it assists. Held: it keeps a joint or the trunk still (stabilizer), shown for reference and never counted as sets. No activation percentages are given: studies of muscle activity do not translate into them.</T>
          </View>
        </View>
      )}

      {c.unknown.sets > 0 && (
        <T v="footnote" color={colors.amber}>{c.unknown.sets} set{c.unknown.sets === 1 ? '' : 's'} not counted to any muscle: {c.unknown.exercises.map((id) => byId[id]?.name ?? id).join(', ')} (no muscle mapping).</T>
      )}
      <T v="footnote" color={colors.faint}>Direct: the main muscles of the exercise. Helper: muscles it works less. A group (chest) counts once per set even when the set works two of its regions. Warm-ups never count; drops and mini-sets are shown apart. Mapping {c.version}.</T>
    </ScrollView>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T v="title" style={type.num}>{n}</T>
      <T v="caption" color={colors.faint} style={{ textTransform: 'none' }}>{label}</T>
    </View>
  );
}
function Legend({ color, text }: { color: string; text: string }) {
  return <Row gap={6}><View style={[styles.cell, { flex: 0, width: 12, height: 12, backgroundColor: color }]} /><T v="footnote" color={colors.dim}>{text}</T></Row>;
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surface3, overflow: 'hidden', flexDirection: 'row' },
  dayHead: { width: 22, textAlign: 'center' },
  cell: { width: 22, height: 16, borderRadius: 4, backgroundColor: colors.surface3 },
});
