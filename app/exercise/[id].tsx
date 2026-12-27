import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { byId, EQUIPMENT_LABEL, exercises, helps, loadKind } from '../../src/catalog';
import { barOf, profileOf } from '../../src/domain/equipment';
import { MuscleDetail } from '../../src/components/MusclePeek';
import { ExerciseImage } from '../../src/components/ExerciseImage';
import { Box } from '../../src/components/Panel';
import { Card, Chip, Press, Row, Screen, Section, Stat, T } from '../../src/components/ui';
import { anatomy } from '../../src/domain/anatomy';
import { bestSet, E1RM_MAX_REPS, E1RM_RULE, liftTrend, setKg, startFor } from '../../src/domain/calc';
import { formatClock } from '../../src/domain/intervals';
import { formatWeight } from '../../src/domain/plates';
import type { Prescription } from '../../src/domain/types';
import { substitutes } from '../../src/domain/program';
import { useStore } from '../../src/store';
import { dayLabel } from '../../src/meals';
import { alpha, colors, space, type, radius } from '../../src/theme';
import { LineChart } from '../../src/components/Charts';

export default function ExerciseDetail() {
  const { id, plan: planned, place } = useLocalSearchParams<{ id: string; plan?: string; place?: string }>();
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const e = byId[id];
  if (!e) return null;
  const muscles = anatomy(e);
  const sex = s.profile.sex === 'female' ? 'female' : 'male';
  const done = s.sessions.filter((x) => x.finishedAt);
  const best = bestSet(done, e.id);
  const lift = liftTrend(done, e.id);
  const trend = lift.points;
  const unit = s.profile.unit;
  const alts = substitutes(e, exercises, s.profile.equipment, 6);
  // Opened from a planned workout: that workout's sets for this exercise, with weights.
  const prescription = (() => { try { return planned ? (JSON.parse(planned) as Prescription) : null; } catch { return null; } })();
  const kind = loadKind(e);
  const { use, profile } = profileOf(e.id, s.profileUse, s.equipmentProfiles);
  // The same planned weights as the workout screen (calc.startFor).
  // This instance's own history: the prescription's occurrence id, else its place among that exercise's
  // entries in the workout (steps.ordinal, passed by the workout card).
  const sets = prescription ? startFor(done, prescription, { kind, unit, use, profile, bar: barOf(e, s.bars, unit), place: Number(place) || 0, help: helps(e.id) }).planned : null;
  const each = kind === 'dumbbell' || kind === 'kettlebell' ? ' each' : '';
  const kg = (v: number | null) => (v === null ? '—' : `${formatWeight(v, unit)} ${unit}${each}`);

  return (
    <Screen>
      <Stack.Screen options={{ title: e.name }} />
      <ExerciseImage exercise={e} style={{ height: 260 }} />
      <View style={{ gap: space.sm }}>
        <T v="title">{e.name}</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          <Chip label={EQUIPMENT_LABEL[e.equipment]} />
          <Chip label={e.level} />
          {e.mechanic && <Chip label={e.mechanic} />}
          {e.unilateral && <Chip label="one side" />}
        </Row>
      </View>
      {!!e.description && <T color={colors.dim}>{e.description}</T>}

      {sets && prescription && (
        <Section title="In this workout">
          <Card style={{ gap: space.sm, borderColor: alpha(colors.cyan, 0.35) }}>
            {sets.warmups.map((w, i) => (
              <Row key={`w${i}`} style={{ justifyContent: 'space-between' }}>
                <Row gap={space.sm}>
                  <Box style={[styles.badge, { borderColor: alpha(colors.amber, 0.5) }]}><T v="caption" color={colors.amber}>W{i + 1}</T></Box>
                  <T v="callout" color={colors.dim}>Warm-up · {Math.round(w.share * 100)}%</T>
                </Row>
                <T v="headline" color={colors.dim} style={type.num}>{kg(w.kg)} × {w.reps}</T>
              </Row>
            ))}
            {sets.working.map((w, i) => (
              <Row key={`s${i}`} style={{ justifyContent: 'space-between' }}>
                <Row gap={space.sm}>
                  <Box style={[styles.badge, { borderColor: alpha(colors.cyan, 0.5) }]}><T v="caption" color={colors.cyan}>{i + 1}</T></Box>
                  <T v="callout">{w.reps}{w.timed ? '' : ` reps · RIR ${w.rir}`}</T>
                </Row>
                <T v="headline" style={type.num}>{kg(sets.workKg)}</T>
              </Row>
            ))}
            <T v="footnote" color={colors.faint}>Rest {formatClock(prescription.restSeconds)} between sets. {sets.basis}</T>
          </Card>
        </Section>
      )}

      {(best || trend.length > 0) && (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            {best && <Stat small label="Best e1RM" value={formatWeight(best.e1rm, unit)} unit={unit} color={colors.lime} />}
            {best && <Stat small label="Best set" value={`${formatWeight(setKg(best.set), unit)}×${best.set.reps}`} />}
            {!best && lift.kind === 'top' && trend.length > 0 && <Stat small label="Top set" value={`${formatWeight(setKg(trend[trend.length - 1].set), unit)}×${trend[trend.length - 1].set.reps}`} />}
          </Row>
          {/* Where the estimate comes from: the set, its day, its RIR and the machine, and the rule (the same on every screen). */}
          {best && <T v="footnote" color={colors.dim}>From {formatWeight(setKg(best.set), unit)} {unit} × {best.set.reps} · {dayLabel(best.date)}{best.set.rir !== null ? ` at RIR ${best.set.rir}` : best.set.rirUnknown ? ' (RIR not assessed)' : ' (no RIR logged)'}{best.set.target?.kind === 'topSet' ? ' · top set' : best.set.target?.kind === 'backOff' ? ' · back-off' : ''}{best.set.profileId ? ` · ${s.equipmentProfiles.find((x) => x.id === best.set.profileId)?.name ?? 'another machine'}` : ''}</T>}
          {trend.length > 1 && <LineChart data={trend.map((t) => t.value)} height={90} />}
          {trend.length > 1 && <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{dayLabel(trend[0].date)} → {dayLabel(trend[trend.length - 1].date)} · {lift.kind === 'top' ? 'heaviest working set per workout' : 'best estimate per workout'}</T>}
          <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{lift.kind === 'top' ? `The chart is the heaviest working set per workout: most sets are above ${E1RM_MAX_REPS} reps. ${E1RM_RULE}` : E1RM_RULE}</T>
        </Card>
      )}

      {muscles && (
        <Section title="Muscles worked">
          <Card>
            <MuscleDetail a={muscles} sex={sex} width={width - space.lg * 4} />
          </Card>
        </Section>
      )}

      {e.steps.length > 0 && (
        <Section title="How to">
          <Card>
            {e.steps.map((step, i) => (
              <Row key={i} style={{ alignItems: 'flex-start' }}>
                <T v="headline" color={colors.cyan} style={{ width: 22 }}>{i + 1}</T>
                <T style={{ flex: 1 }} color={colors.dim}>{step}</T>
              </Row>
            ))}
          </Card>
        </Section>
      )}
      {e.tips.length > 0 && (
        <Section title="Tips">
          <Card>{e.tips.map((t, i) => <T key={i} color={colors.dim}>{t}</T>)}</Card>
        </Section>
      )}
      {alts.length > 0 && (
        <Section title="Alternatives">
          {alts.map((a) => (
            <Press key={a.id} onPress={() => router.push(`/exercise/${a.id}`)}>
              <Row>
                <ExerciseImage exercise={a} thumb style={{ width: 48, height: 48 }} />
                <View style={{ flex: 1 }}>
                  <T v="headline" numberOfLines={1}>{a.name}</T>
                  <T v="label" color={colors.dim}>{EQUIPMENT_LABEL[a.equipment]}</T>
                </View>
              </Row>
            </Press>
          ))}
        </Section>
      )}
      <T v="caption" color={colors.faint} style={{ textAlign: 'center', textTransform: 'none' }}>
        {e.src === 'r' ? 'Exercise data by RepDB (repdb.co)' : 'free-exercise-db (public domain)'}
      </T>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: { minWidth: 28, height: 24, paddingHorizontal: 6, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
