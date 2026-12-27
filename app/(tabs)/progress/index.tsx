import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { byId, exercise } from '../../../src/catalog';
import { ExerciseImage } from '../../../src/components/ExerciseImage';
import { Radar } from '../../../src/components/Radar';
import { Chrome } from '../../../src/components/Chrome';
import { Figure, useStage } from '../../../src/components/Figure';
import { Hero } from '../../../src/components/Hero';
import { CardioStats } from '../../../src/components/CardioStats';
import { MuscleViews } from '../../../src/components/MuscleViews';
import { BarChart, LineChart } from '../../../src/components/Charts';
import { Icon } from '../../../src/components/Icon';
import { Button, Card, Chip, Press, Row, Screen, Section, Segmented, Stat, T } from '../../../src/components/ui';
import {
  effortSummary, fatigueReport, straight, groupByExercise, REGION_NAMES, REGIONS, repDrop, rirToRpe, sessionMinutes, liftTrend, E1RM_MAX_REPS, totalReps, volumeLoad, weekStart, weeklySeries,
} from '../../../src/domain/calc';
import { DAY } from '../../../src/domain/dates';
import { groupSets, regionSets } from '../../../src/domain/taxonomy';
import { formatClock } from '../../../src/domain/intervals';
import { formatWeight, toDisplay } from '../../../src/domain/plates';
import type { Region } from '../../../src/domain/types';
import { today, useStore } from '../../../src/store';
import { alpha, colors, fonts, radius, space, type } from '../../../src/theme';
import { allViews } from '../../../src/domain/bodyStudio';
import { waistOf } from '../../../src/domain/body';
import { behind } from '../../../src/domain/yond';

const LEVELS = [
  { value: 'beginner', label: 'Basic' }, { value: 'intermediate', label: 'More' }, { value: 'advanced', label: 'Deep' }, { value: 'expert', label: 'Expert' },
] as const;
const rank = { beginner: 0, intermediate: 1, advanced: 2, expert: 3 };
const PERIODS = [{ value: 'week', label: 'This week' }, { value: 'last', label: 'Last week' }, { value: 'month', label: '4 weeks' }, { value: 'all', label: 'All' }] as const;
// The basic spider: muscles grouped the way most programs count them.
// Radar groups: one set counts at most once per group (taxonomy.groupSets), so a leg press is one Legs set.
const GROUPS: { key: string; label: string; regions: Region[] }[] = [
  { key: 'chest', label: 'Chest', regions: ['chest'] },
  { key: 'back', label: 'Back', regions: ['upper-back', 'trapezius', 'lower-back'] },
  { key: 'shoulders', label: 'Shoulders', regions: ['deltoids'] },
  { key: 'arms', label: 'Arms', regions: ['biceps', 'triceps', 'forearm'] },
  { key: 'core', label: 'Core', regions: ['abs', 'obliques'] },
  { key: 'glutes', label: 'Glutes', regions: ['gluteal'] },
  { key: 'legs', label: 'Legs', regions: ['quadriceps', 'hamstring', 'adductors', 'calves', 'tibialis'] },
];

export default function Progress() {
  const router = useRouter();
  const s = useStore();
  const unit = s.profile.unit;
  const level = rank[s.analyticsLevel];
  const done = useMemo(() => s.sessions.filter((x) => x.finishedAt), [s.sessions]);
  const [period, setPeriod] = useState<'week' | 'last' | 'month' | 'all'>('week');
  const [region, setRegion] = useState<Region | null>(null);
  const [detail, setDetail] = useState<'basic' | 'detailed'>('basic');
  const [allBody, setAllBody] = useState(false);
  const { width } = useWindowDimensions();
  const inner = width - space.lg * 4;

  const monday = weekStart().getTime();
  const range = period === 'week' ? [monday, Date.now() + DAY] : period === 'last' ? [monday - 7 * DAY, monday] : period === 'month' ? [Date.now() - 28 * DAY, Date.now() + DAY] : [0, Date.now() + DAY];
  const inRange = done.filter((x) => { const t = Date.parse(x.finishedAt!); return t >= range[0] && t < range[1]; });
  const sets = regionSets(inRange, byId);
  const first = done.reduce((t, x) => Math.min(t, Date.parse(x.finishedAt!)), Date.now());
  const weeks = period === 'month' ? 4 : period === 'all' ? Math.max(1, Math.ceil((Date.now() - first) / (7 * DAY))) : 1;
  const volume = inRange.reduce((n, x) => n + volumeLoad(x.sets), 0);
  const minutes = inRange.reduce((n, x) => n + (sessionMinutes(x) ?? 0), 0);
  // No universal target: only the weekly targets you set per group (times the weeks shown).
  const own = s.profile.volumeTargets ?? {};
  const grouped = groupSets(inRange, byId, GROUPS);
  const him = useStage('back'), late = behind(done, today(), (x) => groupSets(x, byId, GROUPS)), lateName = GROUPS.find((g) => g.key === late?.key)?.label ?? '';
  const axes = detail === 'basic'
    ? GROUPS.map((g) => ({ key: g.key, label: g.label, value: Math.round(grouped[g.key] * 10) / 10 }))
    : REGIONS.filter((r) => r !== 'neck').map((r) => ({ key: r, label: REGION_NAMES[r], value: Math.round(sets[r] * 10) / 10 }));
  const targets = detail === 'basic' ? axes.map((a) => (own[a.key] ? own[a.key] * weeks : null)) : null;
  const radarMax = Math.max(1, ...(targets ?? []).map((t) => (t ?? 0) * 1.2), ...axes.map((a) => a.value));

  const series = weeklySeries(done, 8);
  const consistency = series.filter((w) => w.sessions > 0).length;
  const freq = groupByExercise(done.flatMap((x) => straight(x.sets))).sort((a, b) => b.sets.length - a.sets.length).slice(0, 12);
  const [lift, setLift] = useState<string | null>(null);
  const liftId = lift ?? freq[0]?.exerciseId;
  const liftData = liftId ? liftTrend(done, liftId) : null;
  const trend = liftData?.points ?? [];
  const fatigue = fatigueReport(done, s.checks);
  const effort = effortSummary(inRange.flatMap((x) => x.sets));
  const recentSets = done.slice(-6).flatMap((x) => x.sets);
  const rests = straight(recentSets).filter((x) => x.restSeconds !== null);
  const drops = done.slice(-6).flatMap((x) => groupByExercise(x.sets).map((g) => repDrop(g.sets))).filter(Boolean) as { percent: number }[];
  const weights = s.body.filter((b) => b.weightKg);
  const latest = [...s.body].reverse();
  const photoSessions = s.photoSessions.length;
  const lastPhotos = allViews(s.body, s.photoSessions, s.photoAssets)[0]?.date ?? null;
  const waistNow = latest.map((b) => ({ b, cm: waistOf(b) })).find((x) => x.cm !== null);
  const cardioWeeks = Array.from({ length: 8 }, (_, i) => {
    const from = monday - (7 - i) * 7 * DAY;
    return s.cardio.filter((c) => c.completed && Date.parse(c.date) >= from && Date.parse(c.date) < from + 7 * DAY).reduce((n, c) => n + c.minutes, 0);
  });
  const weekLabels = series.map((w) => new Date(w.from).toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' }));
  const tone = fatigue.status === 'Ready' ? colors.lime : fatigue.status === 'Not enough data' ? colors.dim : colors.amber;

  return (
    <Screen bleed>
      <Hero title="Progress" pose="flexside" />
      <Segmented options={LEVELS as any} value={s.analyticsLevel} onChange={(v) => s.set({ analyticsLevel: v as any })} />

      <Segmented options={PERIODS as any} value={period} onChange={(v) => setPeriod(v as any)} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Stat small label="Workouts" value={inRange.length} />
          <Stat small label="Sets" value={inRange.reduce((n, x) => n + straight(x.sets).length, 0)} />
          <Stat small label="Time" value={minutes >= 120 ? (minutes / 60).toFixed(1) : Math.round(minutes)} unit={minutes >= 120 ? 'h' : 'min'} />
        </Row>
        <View style={{ gap: 2 }}>
          <T v="caption" color={colors.faint}>Total volume lifted</T>
          <Row gap={6} style={{ alignItems: 'baseline' }}>
            <T v="big" color={colors.cyan} style={type.num}>{Math.round(toDisplay(volume, unit)).toLocaleString()}</T>
            <T v="headline" color={colors.dim}>{unit}</T>
          </Row>
          <T v="footnote" color={colors.faint}>Weight × reps over every working set; two dumbbells count twice. Consistency {consistency}/8 weeks.</T>
        </View>
      </Card>

      {late && (
        <Card style={{ minHeight: 158, justifyContent: 'center', overflow: 'hidden' }}>
          <View style={{ width: '56%', gap: 6 }}>
            <Chrome style={{ fontFamily: fonts.title, fontSize: 24, lineHeight: 27 }}>{`${lateName} ${lateName.endsWith('s') ? 'are' : 'is'} behind.`}</Chrome>
            <T v="label" color={colors.dim}>{late.now} sets in 7 days. You usually do {late.usual}.</T>
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', right: -14, top: 6 }}><Figure pic={him} width={196} /></View>
        </Card>
      )}

      <Section title="Muscles">
        <MuscleViews done={done} inRange={inRange} sets={sets} width={inner} unit={unit} />
      </Section>

      {/* The week in finer muscle regions, done or planned, and day by day. */}
      <Press onPress={() => router.push('/coverage')} haptic={false} label="Muscle coverage this week">
        <Row gap={6} style={{ justifyContent: 'center' }}>
          <Icon name="square.grid.3x3.fill" size={13} color={colors.cyan} />
          <T v="label" color={colors.cyan}>Muscle coverage · week by week</T>
        </Row>
      </Press>

      <Section title="Sets per muscle" action={<Segmented style={{ width: 170 }} options={[{ value: 'basic', label: 'Basic' }, { value: 'detailed', label: 'Detailed' }]} value={detail} onChange={(v) => setDetail(v as any)} />}>
        <Card style={{ alignItems: 'center' }}>
          <Radar axes={axes} target={targets} max={radarMax} size={Math.min(inner + space.lg, 380)} selected={region} onSelect={(k) => REGIONS.includes(k as Region) && setRegion(k as Region)} />
          <Row gap={space.lg}>
            <Row gap={6}><View style={{ width: 10, height: 10, borderRadius: 1, backgroundColor: alpha(colors.cyan, 0.5), borderWidth: 1.5, borderColor: colors.cyan }} /><T v="footnote" color={colors.dim}>Sets done</T></Row>
            {targets?.some((t) => t) && <Row gap={6}><View style={{ width: 14, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lime }} /><T v="footnote" color={colors.dim}>Your targets</T></Row>}
          </Row>
          <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0, textAlign: 'center' }}>
            {detail === 'basic' ? 'Each working set counts once per group: 1 when it works the group directly, 0.5 when it helps. Drops and mini-sets are not sets.' : 'Per region: 1 for a direct set, 0.5 for a helping set. A set can count in several regions.'} Not a measure of growth.
          </T>
          {detail === 'basic' && (
            <Press onPress={() => router.push('/volume-targets')} hitSlop={10} label="Set your weekly targets">
              <T v="footnote" color={colors.cyan}>{targets?.some((t) => t) ? 'Change your weekly targets' : 'Set your own weekly targets'}</T>
            </Press>
          )}
        </Card>
      </Section>

      {level >= 1 && (
        <Section title="Weekly volume">
          <Card>
            <BarChart data={series.map((w) => Math.round(toDisplay(w.volume, unit)))} labels={weekLabels} format={(v) => `${v.toLocaleString()} ${unit}`} />
          </Card>
        </Section>
      )}

      <Section title="Strength">
        <Card>
          {freq.length ? (
            <>
              <LiftCarousel ids={freq.map((f) => f.exerciseId)} selected={liftId} onSelect={setLift} done={done} unit={unit} />
              {trend.length ? (
                <>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Stat small label={liftData?.kind === 'top' ? `Top set · ${trend[trend.length - 1].set.reps} reps` : 'Estimated 1RM'} value={formatWeight(trend[trend.length - 1].value, unit)} unit={unit} color={colors.cyan} />
                    {trend.length > 1 && <Stat small label="Change" value={`${trend[trend.length - 1].value >= trend[0].value ? '+' : ''}${formatWeight(trend[trend.length - 1].value - trend[0].value, unit)}`} unit={unit} color={trend[trend.length - 1].value >= trend[0].value ? colors.lime : colors.amber} />}
                  </Row>
                  <LineChart data={trend.map((t) => toDisplay(t.value, unit))} />
                  <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{liftData?.kind === 'top' ? `Heaviest working set per workout: the weight lifted, not an estimate. Most sets here are above ${E1RM_MAX_REPS} reps, too many for a 1RM estimate.` : `Epley estimate from working sets of ${E1RM_MAX_REPS} reps or fewer (no warm-ups or steps), the same on every screen. Not a tested max.`}</T>
                </>
              ) : <T v="label" color={colors.faint}>Log a set with weight to see a trend.</T>}
            </>
          ) : <T v="label" color={colors.faint}>Finish a workout to start your history.</T>}
        </Card>
      </Section>

      {level >= 1 && (
        <Section title="Fatigue" action={<Press onPress={() => router.push('/check-in')}><T v="label" color={colors.cyan}>Check in</T></Press>}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View>
                <T v="caption" color={colors.faint}>Training signals · last 7 days</T>
                {/* What the word means: how many signals below were found, nothing more (not a recovery measure). */}
                <T v="title" color={tone}>{fatigue.status === 'Ready' ? 'No signals' : fatigue.status === 'Watch' ? 'One signal' : fatigue.status === 'Ease off' ? 'Several signals' : fatigue.status}</T>
              </View>
              <Icon name="gauge.with.dots.needle.67percent" size={30} color={tone} />
            </Row>
            {fatigue.signals.map((sig) => (
              <Row key={sig.label} style={{ alignItems: 'flex-start' }}>
                <View style={{ width: 6, height: 6, borderRadius: 1, backgroundColor: colors.amber, marginTop: 7 }} />
                <View style={{ flex: 1 }}>
                  <T v="headline">{sig.label}</T>
                  <T v="label" color={colors.dim}>{sig.basis}</T>
                </View>
              </Row>
            ))}
            {fatigue.dipping.length > 0 && (
              <T v="footnote" color={colors.dim}>Weaker three sessions running: {fatigue.dipping.map((d) => exercise(d.exerciseId)?.name ?? d.exerciseId).join(', ')}.</T>
            )}
            {fatigue.review.length > 0 && (
              <View style={{ gap: 2 }}>
                <T v="caption" color={colors.faint}>Worth considering, lightest first</T>
                {fatigue.review.map((r, i) => <T key={i} v="footnote" color={colors.dim}>{i + 1}. {r}</T>)}
                <T v="footnote" color={colors.faint}>Suggestions only: your plan does not change unless you change it.</T>
              </View>
            )}
            <T v="footnote" color={colors.faint}>
              {fatigue.recent} workout{fatigue.recent === 1 ? '' : 's'} · {fatigue.effort.rated} of {fatigue.effort.sets} working sets with RIR · {fatigue.check ? `check-in ${fatigue.check.date}` : 'no check-in in the last 2 days'}. Performance (sets, reps, RIR) and how you said you feel are read separately.
            </T>
            <Row style={{ justifyContent: 'space-between' }}>
              <Stat small label="Avg RIR" value={fatigue.effort.averageRir === null ? '—' : fatigue.effort.averageRir.toFixed(1)} unit={fatigue.effort.averageRir !== null ? `RPE ${rirToRpe(Math.round(fatigue.effort.averageRir)) ?? '≤5'}` : undefined} />
              <Stat small label="0–1 RIR" value={fatigue.effort.nearFailure} unit="sets" />
              {level >= 2 && <Stat small label="sRPE load" value={Math.round(fatigue.weeklyLoad)} unit="AU" />}
            </Row>
            {level >= 2 && (
              <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>
                sRPE load = minutes × session RPE, summed over the last 7 days’ finished workouts (arbitrary units). Signals: ≥50% of rated sets at 0–1 RIR · sets ≥30% above your 4-week average · reps falling ≥25% across sets · energy ≤2, soreness ≥4 or sleep &lt;6 h in your check-in. Indicators, not a recovery measurement.
              </T>
            )}
          </Card>
        </Section>
      )}

      {level >= 2 && (
        <Section title="Rest & sets">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Stat small label="Avg rest" value={rests.length ? formatClock(rests.reduce((n, x) => n + x.restSeconds!, 0) / rests.length) : '—'} />
              <Stat small label="Rep drop" value={drops.length ? `${Math.round(drops.reduce((n, d) => n + d.percent, 0) / drops.length)}%` : '—'} />
              <Stat small label="Reps" value={totalReps(inRange.flatMap((x) => x.sets))} />
            </Row>
            <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>Rest is measured between logged sets in your last 6 workouts. Rep drop compares first and last set at the same load.</T>
          </Card>
        </Section>
      )}

      <CardioStats range={range} monday={monday} weeks={cardioWeeks} labels={weekLabels} />

      <Section title="Body" action={<Press onPress={() => router.push('/body-entry')}><T v="label" color={colors.cyan}>Add</T></Press>}>
        <Card>
          {weights.length ? (
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                <Stat small label="Weight" value={formatWeight(weights[weights.length - 1].weightKg!, unit)} unit={unit} />
                {weights.length > 1 && <Stat small label="Change" value={`${weights[weights.length - 1].weightKg! >= weights[0].weightKg! ? '+' : ''}${(Math.round(toDisplay(weights[weights.length - 1].weightKg! - weights[0].weightKg!, unit) * 10) / 10).toFixed(1)}`} unit={unit} />}
                {waistNow && <Stat small label="Waist" value={waistNow.cm!} unit="cm" />}
              </Row>
              {weights.length > 1 && <LineChart data={weights.map((w) => toDisplay(w.weightKg!, unit))} color={colors.lime} height={90} />}
            </>
          ) : <Button small kind="secondary" icon="scalemass.fill" title="Log your weight" onPress={() => router.push('/body-entry')} />}
          {/* Every weigh-in, newest first: tap one to correct or delete it. */}
          {s.body.length > 0 && (
            <View style={{ gap: 0 }}>
              {[...s.body].reverse().slice(0, allBody ? undefined : 5).map((b) => (
                <Press key={b.id} onPress={() => router.push({ pathname: '/body-entry', params: { id: b.id } })} haptic={false} label={`Edit ${b.date}`}>
                  <Row style={{ paddingVertical: space.sm, borderTopWidth: 0.5, borderTopColor: colors.hairline }}>
                    <T v="label" color={colors.dim} style={{ flex: 1 }}>{new Date(`${b.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</T>
                    <T v="headline" style={type.num}>{b.weightKg ? `${(Math.round(toDisplay(b.weightKg, unit) * 10) / 10).toFixed(1)} ${unit}` : '—'}</T>
                    {waistOf(b) !== null ? <T v="label" color={colors.faint} style={[type.num, { width: 64, textAlign: 'right' }]}>{waistOf(b)} cm</T> : <View style={{ width: 64 }} />}
                    <Icon name="chevron.right" size={12} color={colors.faint} style={{ marginLeft: space.sm }} />
                  </Row>
                </Press>
              ))}
              {s.body.length > 5 && (
                <Press onPress={() => setAllBody(!allBody)} haptic={false} style={{ paddingTop: space.sm }}>
                  <T v="label" color={colors.cyan} style={{ textAlign: 'center' }}>{allBody ? 'Show fewer' : `Show all ${s.body.length}`}</T>
                </Press>
              )}
            </View>
          )}
        </Card>
        <Card onPress={() => router.push('/coach-review')}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}><T v="headline">Weekly coach review</T><T v="footnote" color={colors.dim}>How complete the week is, and suggestions to review</T></View>
            <Icon name="chevron.right" size={12} color={colors.faint} />
          </Row>
        </Card>
        {/* Body Studio: photos stay behind its lock, so Progress shows counts only. */}
        <Card onPress={() => router.push('/body-studio')} style={{ gap: space.sm }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="caption" color={colors.cyan}>Body Studio</T>
            <Icon name="chevron.right" size={12} color={colors.faint} />
          </Row>
          <T v="footnote" color={colors.dim}>{photoSessions ? `${photoSessions} photo session${photoSessions === 1 ? '' : 's'}${lastPhotos ? ` · last ${new Date(`${lastPhotos}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}` : 'Guided progress photos, hands-free, private to this iPhone.'}</T>
          <Button small kind="primary" icon="camera.fill" title="Open Body Studio" onPress={() => router.push('/body-studio')} />
        </Card>
      </Section>

      {level >= 3 && (
        <Section title="Data quality">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Stat small label="Workouts" value={done.length} />
              <Stat small label="RIR rated" value={`${Math.round(effortSummary(done.flatMap((x) => x.sets)).coverage * 100)}%`} />
              <Stat small label="Weigh-ins" value={weights.length} />
            </Row>
            <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>Advice stays general until there are at least two sessions per exercise with effort ratings.</T>
          </Card>
        </Section>
      )}
      <View style={{ height: 1, backgroundColor: alpha(colors.cyan, 0) }} />
    </Screen>
  );
}

/** Lifts as swipeable cards: picture, estimated max (or top set, said so), change and a small trend line. */
function LiftCarousel({ ids, selected, onSelect, done, unit }: { ids: string[]; selected?: string; onSelect: (id: string) => void; done: Parameters<typeof liftTrend>[0]; unit: 'kg' | 'lb' }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={152} decelerationRate="fast" contentContainerStyle={{ gap: space.sm, paddingRight: space.lg }} style={{ marginHorizontal: -space.lg, paddingLeft: space.lg }}>
      {ids.map((id) => {
        const e = exercise(id);
        const lt = liftTrend(done, id);
        const t = lt.points;
        const last = t[t.length - 1]?.value ?? 0;
        const change = t.length > 1 ? last - t[0].value : 0;
        const on = id === selected;
        return (
          <Press key={id} onPress={() => onSelect(id)} style={{ width: 144, padding: space.sm, gap: 6, borderRadius: radius.lg, backgroundColor: on ? alpha(colors.cyan, 0.12) : colors.surface2, borderWidth: 1, borderColor: on ? alpha(colors.cyan, 0.6) : 'transparent' }}>
            {e && <ExerciseImage exercise={e} thumb style={{ width: 128, height: 72 }} />}
            <T v="footnote" numberOfLines={2} style={{ minHeight: 32 }}>{e?.name ?? id}</T>
            <Row gap={4} style={{ alignItems: 'baseline' }}>
              <T v="headline" color={on ? colors.cyan : colors.text} style={type.num}>{last ? formatWeight(last, unit) : '—'}</T>
              <T v="footnote" color={colors.faint}>{last ? unit : ''}</T>
              {t.length > 1 && <T v="footnote" color={change >= 0 ? colors.lime : colors.amber} style={type.num}>{change >= 0 ? '+' : ''}{formatWeight(change, unit)}</T>}
            </Row>
            {t.length > 1 ? <LineChart data={t.map((x) => toDisplay(x.value, unit))} height={26} color={on ? colors.cyan : colors.dim} /> : <View style={{ height: 26 }} />}
            <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{last ? (lt.kind === 'top' ? 'Top set' : 'Estimated 1RM') : ' '}</T>
          </Press>
        );
      })}
    </ScrollView>
  );
}
