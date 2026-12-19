import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Line, Path, Pattern, Rect, Text as SvgText } from 'react-native-svg';

import { Button, Card, Press, Row, Screen, Segmented, T } from '../src/components/ui';
import { addDays, dayOfWeek } from '../src/domain/dates';
import { weightTrend } from '../src/domain/energy';
import { type Eaten, foodTrends, PROTEIN_BAND } from '../src/domain/foodTrends';
import { formatWeight } from '../src/domain/plates';
import { clock, foodDaysOf, intakeNutrients, isPlanned, latestWeight, today, useStore } from '../src/store';
import { colors, radius, space, type } from '../src/theme';

/**
 * Food trends over 7 to 90 days. Every finished day with food counts (today is drawn hatched until it ends);
 * days with nothing logged are gaps, never zero. Beyond calories and weight: protein per kg, protein meals,
 * protein after training, training against rest days, food quality, when you eat, caffeine near sleep, and
 * links in your own data. Each card names its source; a tap on it explains the finding in a few lines.
 */
const SOURCES = {
  racette: ['Racette et al. 2008 · Obesity', 'In a year-long trial, adults ate more on Saturdays, enough to stop their weekday weight loss on weekends. Comparing your weekend and weekday calories shows whether that happens to you.'],
  morton: ['Morton et al. 2018 · Br J Sports Med', 'A meta-analysis of 49 trials (1,863 people training with weights): extra protein added muscle and strength, with the gain levelling off near 1.6 g per kg of bodyweight a day. Up to about 2.2 g/kg covers the people who respond most.'],
  schoenfeld: ['Schoenfeld & Aragon 2018 · JISSN', 'To make the most of protein for muscle, the review suggests about 0.4 g per kg in each meal, over at least four meals, which reaches at least 1.6 g/kg a day.'],
  issn: ['Kerksick et al. 2017 · ISSN position stand', 'Protein from right after training up to 2 hours later strongly raises muscle building. Carbohydrate before and around training fuels the work and refills muscle glycogen, so training days usually call for a little more of both.'],
  fibre: ['IOM fibre · Institute of Medicine, Adequate Intake', '14 g of fibre for every 1000 kcal eaten (about 25 g a day for women, 38 g for men), set from the lower risk of heart disease seen at that intake.'],
  rolls: ['Rolls 2009 · Physiology & Behavior', 'People tend to eat a similar weight of food, so foods with fewer calories per gram (fruit, vegetables, soups, lean protein) fill you up on fewer calories. Drinks are left out of the figure.'],
  hall: ['Hall et al. 2019 · Cell Metabolism', 'In a 4-week ward study, people offered ultra-processed meals ate about 500 kcal a day more than when offered unprocessed meals matched for sugar, fat, fibre and salt, and gained 0.9 kg in two weeks. NOVA 4 marks ultra-processed foods on Open Food Facts.'],
  who: ['WHO 2015, 2023 · World Health Organization', 'Free sugars under 10% of daily calories, and saturated fat at 10% or less. Label sugars include fruit and milk sugar, so the figure here is an upper bound for free sugars.'],
  vujovic: ['Vujović et al. 2022 · Cell Metabolism', 'In a tightly controlled trial, the same meals eaten about 4 hours later made people hungrier and lowered the calories they burned while awake.'],
  drake: ['Drake et al. 2013 · J Clin Sleep Med', '400 mg of caffeine taken 6 hours before bed still cut sleep by more than an hour, and people did not notice the loss. The study was small, but later work agrees.'],
  khatib: ['Al Khatib et al. 2017 · Eur J Clin Nutr', 'Across 11 studies, short sleep led people to eat about 385 kcal more the next day, without burning more. Your figure comes from your check-ins and food, and is a hint, not proof.'],
} as const;
type Source = keyof typeof SOURCES;

const RANGES = [{ value: 7, label: '7 days' }, { value: 14, label: '14 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }];
const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function Src({ k }: { k: Source }) {
  const [title, text] = SOURCES[k];
  return (
    <Press onPress={() => Alert.alert(title, text)} haptic={false} hitSlop={8} label={`Source: ${title}`} style={{ backgroundColor: 'rgba(64, 224, 240, 0.1)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 }}>
      <T style={{ fontSize: 11, fontWeight: '600' }} color={colors.cyan}>{title.split(' · ')[0]} ›</T>
    </Press>
  );
}
function Head({ title, right }: { title: string; right?: ReactNode }) {
  return <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}><T v="caption" color={colors.dim} style={{ flex: 1 }}>{title}</T>{right}</Row>;
}
function Big({ value, unit, color = colors.text }: { value: string; unit?: string; color?: string }) {
  return <T style={[type.big, { fontSize: 28, lineHeight: 34 }]} color={color}>{value}{unit ? <T v="label" color={colors.dim}> {unit}</T> : null}</T>;
}
const hm = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;
const n0 = (v: number) => Math.round(v).toLocaleString();

export default function FoodTrends() {
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const [range, setRange] = useState(14);
  const to = today();
  const from = addDays(to, -(range - 1));
  const days = Array.from({ length: range }, (_, i) => addDays(from, i));
  const complete = foodDaysOf(s);
  // What was eaten: logged foods whose time has come, and ticked supplements, each with its local time.
  const eaten: Eaten[] = [
    ...s.entries.filter((e) => e.date >= from && e.date <= to && !isPlanned(e)).map((e) => ({ date: e.date, time: e.time ?? null, nutrients: e.nutrients, grams: e.basis === 'g' ? e.amount : null, nova: s.foods[e.foodId]?.nova ?? null })),
    // A supplement ticked on its own day has that moment as its time; one ticked later for an earlier day has no time.
    ...s.intakes.filter((i) => i.date >= from && i.date <= to).flatMap((i) => { const n = intakeNutrients(s, i); const at = new Date(i.takenAt); return n ? [{ date: i.date, time: today(at) === i.date ? clock(at) : null, nutrients: n, grams: null, nova: null }] : []; }),
  ];
  const kg = latestWeight(s);
  const t = foodTrends({ days, complete, eaten, workouts: s.sessions.filter((x) => x.finishedAt).map((x) => ({ date: x.date, finishedAt: x.finishedAt! })), checks: s.checks, weightKg: kg, targetKcal: s.targets.kcal });
  const trend = weightTrend(s.body, from, to);
  const unit = s.profile.unit;
  const W = width - space.lg * 4;
  const short = range <= 14;
  const X = (i: number) => 8 + (range > 1 ? (i / (range - 1)) * (W - 16) : 0);
  const dayTick = (i: number) => (short ? LETTER[dayOfWeek(days[i])] : i % Math.ceil(range / 7) === 0 ? String(Number(days[i].slice(8))) : '');
  const weekend = (i: number) => [0, 6].includes(dayOfWeek(days[i]));

  // Calories, one bar a day.
  const H = 140, gap = range > 30 ? 1 : range > 14 ? 2 : 4, bw = (W - (range - 1) * gap) / range;
  const max = Math.max(s.targets.kcal * 1.15, ...t.totals.map((d) => d.kcal));
  const Y = (v: number) => H - 18 - (v / max) * (H - 28);
  const weighs = s.body.filter((b) => b.weightKg !== null && b.date >= from && b.date <= to);
  const lo = Math.min(...weighs.map((b) => b.weightKg!), Infinity), hi = Math.max(...weighs.map((b) => b.weightKg!), -Infinity);
  const WY = (v: number) => 62 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * 50;
  const di = (d: string) => days.indexOf(d);
  const p = t.protein;

  return (
    <Screen style={{ gap: space.md }}>
      <Segmented options={RANGES} value={range} onChange={setRange} />

      <Card style={{ gap: space.sm }}>
        <Head title={`Calories · ${range} days`} right={<T v="caption" color={colors.dim}>{t.complete} complete</T>} />
        <Big value={t.mean ? n0(t.mean.kcal) : '—'} unit={t.mean ? 'kcal a day' : 'no finished day with food yet'} />
        <Svg width={W} height={H} accessibilityLabel={`Daily calories over ${range} days, ${t.complete} complete`}>
          <Defs>
            <Pattern id="stripe" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><Rect width={3} height={6} fill={colors.cyan} /></Pattern>
          </Defs>
          <Line x1={0} x2={W} y1={Y(s.targets.kcal)} y2={Y(s.targets.kcal)} stroke={colors.lime} strokeDasharray="4 4" strokeOpacity={0.7} />
          <SvgText x={W} y={Y(s.targets.kcal) - 4} fill={colors.lime} fontSize={10} textAnchor="end">target {n0(s.targets.kcal)}</SvgText>
          {t.totals.map((d, i) => d.logged && <Rect key={d.date} x={i * (bw + gap)} y={Y(d.kcal)} width={bw} height={H - 18 - Y(d.kcal)} rx={Math.min(4, bw / 2)} fill={d.complete ? colors.cyan : 'url(#stripe)'} opacity={d.complete ? 1 : 0.75} />)}
          {t.totals.map((d, i) => !d.logged && <Rect key={`m${d.date}`} x={i * (bw + gap)} y={H - 20} width={bw} height={2} fill={colors.surface3} />)}
          {days.map((d, i) => dayTick(i) !== '' && <SvgText key={`l${d}`} x={i * (bw + gap) + bw / 2} y={H - 4} fill={weekend(i) ? colors.dim : colors.faint} fontSize={9} fontWeight={weekend(i) ? '700' : '400'} textAnchor="middle">{dayTick(i)}</SvgText>)}
        </Svg>
        {t.weekend.weekend !== null && t.weekend.weekday !== null && (
          <View style={{ backgroundColor: colors.surface2, borderRadius: radius.md, padding: space.md }}>
            <T v="footnote" color={colors.dim}>Weekend days <T v="footnote" style={type.num}>{n0(t.weekend.weekend)}</T> vs weekdays <T v="footnote" style={type.num}>{n0(t.weekend.weekday)}</T> kcal: <T v="footnote" style={[type.num, { fontWeight: '600' }]}>{t.weekend.weekend - t.weekend.weekday >= 0 ? '+' : '−'}{n0(Math.abs(t.weekend.weekend - t.weekend.weekday))} kcal</T> on Saturday and Sunday ({t.weekend.weekendDays} and {t.weekend.weekdayDays} days)</T>
          </View>
        )}
        <Row style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.faint} style={{ flex: 1 }}>Today is hatched until it ends; empty days are gaps, not zero.</T><Src k="racette" /></Row>
      </Card>

      <Card style={{ gap: space.sm }}>
        <Head title="Weight trend" right={<T v="caption" color={trend.weighIns >= Math.min(8, range) ? colors.lime : colors.amber}>{trend.weighIns} weigh-ins</T>} />
        <Big value={trend.kgPerWeek === null ? '—' : `${trend.kgPerWeek < 0 ? '−' : '+'}${formatWeight(Math.abs(trend.kgPerWeek), unit)}`} unit={trend.kgPerWeek === null ? 'not enough weigh-ins' : `${unit} a week`} />
        {weighs.length > 0 && (
          <Svg width={W} height={74} accessibilityLabel={`${weighs.length} weigh-ins in ${range} days`}>
            {weighs.length > 1 && trend.kgPerWeek !== null && <Path d={`M${X(di(weighs[0].date))} ${WY(weighs[0].weightKg!)} L${X(di(weighs[weighs.length - 1].date))} ${WY(weighs[0].weightKg! + (trend.kgPerWeek / 7) * (di(weighs[weighs.length - 1].date) - di(weighs[0].date)))}`} stroke={colors.lime} strokeWidth={3} strokeLinecap="round" />}
            {weighs.map((b) => <Circle key={b.id} cx={X(di(b.date))} cy={WY(b.weightKg!)} r={3.5} fill={colors.surface} stroke={colors.lime} strokeWidth={1.8} />)}
          </Svg>
        )}
        <T v="footnote" color={colors.faint}>Day-to-day weight moves with water and food; only the trend over weeks is read.</T>
      </Card>

      {p ? (
        <>
          <Card style={{ gap: space.sm }}>
            <Head title="Protein per kg of bodyweight" right={<Src k="morton" />} />
            <Big value={p.perKg === null ? '—' : p.perKg.toFixed(1)} unit={p.perKg === null ? 'no finished day yet' : `g/kg a day · ${t.mean ? n0(t.mean.protein) : '—'} g`} />
            <Svg width={W} height={130} accessibilityLabel={`Protein per kg each day against ${PROTEIN_BAND[0]} to ${PROTEIN_BAND[1]} g per kg`}>
              {(() => {
                const top = Math.max(2.7, ...p.perDayKg.filter((v): v is number => v !== null)), bottom = 0.8;
                const PY = (v: number) => 112 - ((v - bottom) / (top - bottom)) * 104;
                return (
                  <>
                    <Rect x={0} y={PY(PROTEIN_BAND[1])} width={W} height={PY(PROTEIN_BAND[0]) - PY(PROTEIN_BAND[1])} rx={6} fill={colors.cyanSoft} />
                    <SvgText x={W - 4} y={PY(PROTEIN_BAND[1]) + 12} fill={colors.dim} fontSize={10} textAnchor="end">{PROTEIN_BAND[1]}</SvgText>
                    <SvgText x={W - 4} y={PY(PROTEIN_BAND[0]) - 4} fill={colors.dim} fontSize={10} textAnchor="end">{PROTEIN_BAND[0]} g/kg</SvgText>
                    {p.perDayKg.map((v, i) => v !== null && <Circle key={days[i]} cx={X(i)} cy={PY(Math.max(bottom, v))} r={short ? 5 : 3} fill={t.totals[i].complete ? colors.cyan : 'none'} stroke={t.totals[i].complete ? colors.surface : colors.cyan} strokeWidth={t.totals[i].complete ? 2 : 1.5} />)}
                    {days.map((d, i) => dayTick(i) !== '' && <SvgText key={`p${d}`} x={X(i)} y={128} fill={colors.faint} fontSize={9} textAnchor="middle">{dayTick(i)}</SvgText>)}
                  </>
                );
              })()}
            </Svg>
            <T v="footnote" color={colors.dim}>Most of the gain comes by about {PROTEIN_BAND[0]} g/kg; more did not add muscle in the pooled trials. <T v="footnote">{p.daysReached} of {t.complete} days</T> reached {PROTEIN_BAND[0]}. From your latest weigh-in, {formatWeight(p.kg, unit)} {unit}.</T>
          </Card>

          <Card style={{ gap: space.sm }}>
            <Head title="Protein spread over the day" right={<Src k="schoenfeld" />} />
            <Big value={p.mealsMean === null ? '—' : p.mealsMean.toFixed(1)} unit={`meals a day with ${p.mealMin} g or more`} />
            <Svg width={W} height={92} accessibilityLabel={`Meals with ${p.mealMin} grams of protein or more, each day`}>
              <Line x1={0} x2={W} y1={76 - 3.5 * 14} y2={76 - 3.5 * 14} stroke={colors.lime} strokeDasharray="3 4" strokeOpacity={0.6} />
              <SvgText x={W} y={76 - 3.5 * 14 - 4} fill={colors.lime} fontSize={10} textAnchor="end">4 a day</SvgText>
              {p.meals.map((m, i) => (short
                ? Array.from({ length: 5 }, (_, k) => <Circle key={`${days[i]}${k}`} cx={X(i)} cy={72 - k * 14} r={5} fill={m !== null && k < m ? (t.totals[i].complete ? colors.cyan : 'none') : colors.surface3} stroke={m !== null && k < m && !t.totals[i].complete ? colors.cyan : 'none'} strokeWidth={1.5} />)
                : m !== null && <Rect key={days[i]} x={X(i) - Math.max(1, bw / 2)} y={77 - Math.min(5, m) * 14} width={Math.max(2, bw)} height={Math.min(5, m) * 14} rx={1} fill={colors.cyan} opacity={t.totals[i].complete ? 1 : 0.5} />))}
              {days.map((d, i) => dayTick(i) !== '' && <SvgText key={`q${d}`} x={X(i)} y={90} fill={colors.faint} fontSize={9} textAnchor="middle">{dayTick(i)}</SvgText>)}
            </Svg>
            <T v="footnote" color={colors.dim}>{p.mealMin} g is 0.4 g per kg of your weight; foods eaten within 30 minutes count as one meal. <T v="footnote">{p.daysWith4} of {t.complete} days</T> had four or more.</T>
          </Card>

          {t.afterTraining.length > 0 && (
            <Card style={{ gap: space.sm }}>
              <Head title="Protein after training" right={<Src k="issn" />} />
              <Big value={String(t.afterTraining.filter((a) => a.ok).length)} unit={`of ${t.afterTraining.length} workout${t.afterTraining.length === 1 ? '' : 's'}`} />
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {t.afterTraining.slice(-12).map((a, i) => (
                  <View key={`${a.date}${i}`} accessibilityLabel={`${a.date}: ${a.protein} g within 2 hours`} style={{ width: 40, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: a.ok ? colors.cyanSoft : colors.surface2, borderWidth: 1, borderColor: a.ok ? colors.cyan : colors.hairline }}>
                    <T style={{ fontSize: 13 }} color={a.ok ? colors.cyan : colors.faint}>{a.ok ? '✓' : '–'}</T>
                    <T style={{ fontSize: 10 }} color={colors.dim}>{new Date(`${a.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</T>
                  </View>
                ))}
              </Row>
              <T v="footnote" color={colors.dim}>Workouts followed by {p.mealMin} g of protein or more within 2 hours of finishing (supplements count).</T>
            </Card>
          )}
        </>
      ) : (
        <Card style={{ gap: 4 }}>
          <Head title="Protein per kg" right={<Src k="morton" />} />
          <T v="footnote" color={colors.dim}>Add a weigh-in to see protein per kg of your weight, protein meals and protein after training.</T>
        </Card>
      )}

      {t.trainingVsRest.training.days > 0 && t.trainingVsRest.rest.days > 0 && (
        <Card style={{ gap: space.sm }}>
          <Head title="Training days vs rest days" right={<Src k="issn" />} />
          <Row gap={space.lg}>
            <Row gap={6}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.cyan }} /><T v="footnote" color={colors.dim}>Training · {t.trainingVsRest.training.days} days</T></Row>
            <Row gap={6}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.steel }} /><T v="footnote" color={colors.dim}>Rest · {t.trainingVsRest.rest.days} days</T></Row>
          </Row>
          {([['Calories', 'kcal', (v: number) => n0(v)], ['Carbs g/kg', 'carbsPerKg', (v: number) => v.toFixed(1)], ['Protein g/kg', 'proteinPerKg', (v: number) => v.toFixed(1)]] as const).map(([name, k, f]) => {
            const a = t.trainingVsRest.training[k], b = t.trainingVsRest.rest[k];
            if (a === null || b === null) return null;
            const m = Math.max(a, b) * 1.1 || 1;
            return (
              <View key={k} style={{ gap: 3, marginTop: 4 }}>
                <T v="footnote">{name}</T>
                {[[a, colors.cyan, colors.text], [b, colors.steel, colors.dim]].map(([v, c, ink], j) => (
                  <Row key={j} gap={space.sm}>
                    <View style={{ flex: 1, height: 10 }}><View style={{ width: `${((v as number) / m) * 100}%`, height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: c as string }} /></View>
                    <T v="footnote" color={ink as string} style={[type.num, { width: 50, textAlign: 'right' }]}>{f(v as number)}</T>
                  </Row>
                ))}
              </View>
            );
          })}
          <T v="footnote" color={colors.dim}>{(t.trainingVsRest.training.carbsPerKg ?? 0) > (t.trainingVsRest.rest.carbsPerKg ?? 0) ? 'You eat more carbs on training days. ' : 'Your carbs are not higher on training days. '}Carbs fuel the work and protein the repair, so a little more of both on training days is the usual pattern.</T>
        </Card>
      )}

      {t.complete > 0 && (
        <Card style={{ gap: space.sm }}>
          <Head title="Food quality" right={<T v="caption" color={colors.faint}>complete days</T>} />
          <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
            <Tile name="Fibre" value={t.quality.fibrePer1000 === null ? '—' : t.quality.fibrePer1000.toFixed(1)} unit="g per 1000 kcal" warn={t.quality.fibrePer1000 !== null && t.quality.fibrePer1000 < 14} series={t.quality.series.fibre} refLine={14}
              note={t.quality.fibrePer1000 === null ? 'No fibre on these labels' : `${t.quality.fibrePer1000 < 14 ? '⚠ Below 14' : 'At or above 14'} · ${Math.round(t.quality.fibreCoverage * 100)}% of calories had a value`} k="fibre" />
            <Tile name="Energy density" value={t.quality.density === null ? '—' : t.quality.density.toFixed(1)} unit="kcal per gram" series={t.quality.series.density}
              note="Food only, drinks left out. Lower fills you up more for the same calories." k="rolls" />
          </Row>
          <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
            <Tile name="Ultra-processed" value={t.quality.upfPct === null ? '—' : `${t.quality.upfPct}%`} unit="of calories" series={t.quality.series.upf}
              note={t.quality.upfPct === null ? 'No processing level on these foods' : `NOVA 4, from the ${Math.round(t.quality.upfCoverage * 100)}% of calories with a level`} k="hall" />
            <Tile name="Saturated fat · sugars" value={t.quality.satFatPct === null ? '—' : `${t.quality.satFatPct}%`} unit={t.quality.sugarPct === null ? 'of calories' : `· sugars ${t.quality.sugarPct}%`} warn={t.quality.satFatPct !== null && t.quality.satFatPct > 10} series={t.quality.series.satFat} refLine={10}
              note={`Limits 10% each${t.quality.satFatPct !== null && t.quality.satFatPct > 10 ? ' · ⚠ saturated fat above' : ''}. Label sugars include fruit and milk sugar.`} k="who" />
          </Row>
        </Card>
      )}

      {t.complete > 0 && (
        <Card style={{ gap: space.sm }}>
          <Head title="When you eat" right={<Src k="vujovic" />} />
          <Row gap={space.xl}>
            <View><Big value={t.timing.windowMin === null ? '—' : hm(t.timing.windowMin)} /><T v="footnote" color={colors.faint}>eating window</T></View>
            <View><Big value={t.timing.lateShare === null ? '—' : `${Math.round(t.timing.lateShare * 100)}%`} /><T v="footnote" color={colors.faint}>calories within 3 h of sleep</T></View>
          </Row>
          <DayClock days={days.slice(-14)} eaten={eaten} checks={s.checks} W={W} />
          <T v="footnote" color={colors.dim}>{t.timing.nights ? `Sleep from ${t.timing.nights} check-in${t.timing.nights === 1 ? '' : 's'} with bed and wake times. ` : 'Add bed and wake times in your check-ins to see eating close to sleep. '}In a controlled trial, the same meals eaten about 4 hours later made people hungrier and burned fewer calories while awake.</T>
        </Card>
      )}

      {t.timing.caffeineNights > 0 && (
        <Card style={{ gap: space.sm }}>
          <Head title="Caffeine and sleep" right={<Src k="drake" />} />
          <Big value={`${t.timing.caffeineDays} of ${t.timing.caffeineNights}`} color={t.timing.caffeineDays ? colors.amber : colors.text} />
          <T v="footnote" color={colors.dim}>days with caffeine had it within 6 h of going to sleep</T>
          <T v="footnote" color={colors.dim}>In the study, 400 mg six hours before bed cut sleep by more than an hour, and people did not notice it.</T>
        </Card>
      )}

      <Card style={{ gap: space.sm }}>
        <Head title="Your patterns" right={<T v="caption" color={colors.faint}>your data, not proof</T>} />
        <T v="headline">After a short night</T>
        {t.sleep.short.days >= 3 && t.sleep.long.days >= 3 ? (
          <>
            {[[`After < 6 h · ${t.sleep.short.days}`, t.sleep.short.kcal!, colors.cyan], [`After 7 h + · ${t.sleep.long.days}`, t.sleep.long.kcal!, colors.steel]].map(([label, v, c]) => (
              <Row key={label as string} gap={space.sm}>
                <T v="footnote" color={colors.dim} style={{ width: 104 }}>{label}</T>
                <View style={{ flex: 1, height: 10 }}><View style={{ width: `${((v as number) / (Math.max(t.sleep.short.kcal!, t.sleep.long.kcal!) || 1)) * 100}%`, height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: c as string }} /></View>
                <T v="footnote" style={[type.num, { width: 50, textAlign: 'right' }]}>{n0(v as number)}</T>
              </Row>
            ))}
            <Row style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.faint}>{t.sleep.short.kcal! - t.sleep.long.kcal! >= 0 ? '+' : '−'}{n0(Math.abs(t.sleep.short.kcal! - t.sleep.long.kcal!))} kcal · studies average +385</T><Src k="khatib" /></Row>
          </>
        ) : (
          <Row style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.dim} style={{ flex: 1 }}>Needs 3 nights under 6 h and 3 of 7 h or more with food logged the next day (now {t.sleep.short.days} and {t.sleep.long.days}).</T><Src k="khatib" /></Row>
        )}
        <View style={{ height: 1, backgroundColor: colors.hairline, marginVertical: space.xs }} />
        <T v="headline">How steady your calories are</T>
        <T v="footnote" color={colors.dim}>{t.complete ? <><T v="footnote">{t.steady.within10} of {t.complete} days</T> within 10% of your target{t.steady.spread !== null ? <> · day-to-day spread <T v="footnote">±{n0(t.steady.spread)} kcal</T></> : null}</> : 'No finished day with food yet.'}</T>
      </Card>

      <Button kind="secondary" icon="slider.horizontal.3" title="Review targets" onPress={() => router.push('/target-review')} />
    </Screen>
  );
}

function Tile({ name, value, unit, note, series, refLine, warn, k }: { name: string; value: string; unit: string; note: string; series: (number | null)[]; refLine?: number; warn?: boolean; k: Source }) {
  const [w, setW] = useState(0);
  const pts = series.map((v, i) => [i, v] as const).filter((x): x is readonly [number, number] => x[1] !== null);
  const vals = [...pts.map((x) => x[1]), ...(refLine !== undefined ? [refLine] : [])];
  const lo = Math.min(...vals) * 0.92, hi = Math.max(...vals) * 1.05 || 1, h = 34;
  const SX = (i: number) => 3 + (series.length > 1 ? (i / (series.length - 1)) * (w - 6) : 0), SY = (v: number) => h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6);
  return (
    <View style={{ flex: 1, minWidth: 0, backgroundColor: colors.surface2, borderRadius: radius.md, padding: 10, gap: 4 }} onLayout={(e) => setW(e.nativeEvent.layout.width - 20)}>
      <T v="footnote" color={colors.dim}>{name}</T>
      <T style={[type.num, { fontSize: 22, fontWeight: '700' }]} color={warn ? colors.amber : colors.text}>{value} <T v="footnote" color={colors.dim}>{unit}</T></T>
      {w > 0 && pts.length > 1 && (
        <Svg width={w} height={h}>
          {refLine !== undefined && <Line x1={0} x2={w} y1={SY(refLine)} y2={SY(refLine)} stroke={colors.amber} strokeDasharray="3 3" strokeOpacity={0.8} />}
          <Path d={pts.map(([i, v], j) => `${j ? 'L' : 'M'}${SX(i)} ${SY(v)}`).join(' ')} fill="none" stroke={colors.cyan} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={SX(pts[pts.length - 1][0])} cy={SY(pts[pts.length - 1][1])} r={3} fill={colors.cyan} />
        </Svg>
      )}
      <T v="footnote" color={colors.faint} style={{ fontSize: 12, flex: 1 }}>{note}</T>
      <View style={{ alignSelf: 'flex-start' }}><Src k={k} /></View>
    </View>
  );
}

/** Each day a row from 05:00 to 03:00: foods (bigger = more kcal), caffeine (diamond), and sleep from check-ins. */
function DayClock({ days, eaten, checks, W }: { days: string[]; eaten: Eaten[]; checks: { date: string; sleepStart?: string; sleepEnd?: string }[]; W: number }) {
  const x0 = 40, x1 = W - 4, T0 = 5, span = 22, rowH = 17, top = 20;
  const TX = (h: number) => x0 + ((h - T0) / span) * (x1 - x0);
  const hours = (iso: string, date: string) => { const d = new Date(iso); const base = new Date(`${date}T00:00:00`); return (d.getTime() - base.getTime()) / 3600000; };
  const H = top + days.length * rowH + 4;
  return (
    <Svg width={W} height={H} accessibilityLabel="When you ate, any caffeine and your sleep, one row a day">
      {[6, 9, 12, 15, 18, 21, 24].map((h) => [
        <Line key={`g${h}`} x1={TX(h)} x2={TX(h)} y1={top - 6} y2={H - 4} stroke={colors.hairline} />,
        <SvgText key={`t${h}`} x={TX(h)} y={10} fill={colors.faint} fontSize={9} textAnchor="middle">{String(h % 24).padStart(2, '0')}</SvgText>,
      ])}
      {days.map((d, i) => {
        const y = top + i * rowH;
        const woke = checks.find((c) => c.date === d)?.sleepEnd, slept = checks.find((c) => c.date === addDays(d, 1))?.sleepStart;
        const wakeH = woke ? hours(woke, d) : null, bedH = slept ? hours(slept, d) : null;
        return [
          <SvgText key={`l${d}`} x={0} y={y + 4} fill={[0, 6].includes(dayOfWeek(d)) ? colors.dim : colors.faint} fontSize={9}>{`${LETTER[dayOfWeek(d)]} ${Number(d.slice(8))}`}</SvgText>,
          wakeH !== null && wakeH > T0 && <Rect key={`w${d}`} x={TX(T0)} y={y - 3} width={TX(Math.min(wakeH, T0 + span)) - TX(T0)} height={7} rx={3} fill={colors.surface3} />,
          bedH !== null && bedH < T0 + span && <Rect key={`b${d}`} x={TX(Math.max(T0, bedH))} y={y - 3} width={x1 - TX(Math.max(T0, bedH))} height={7} rx={3} fill={colors.surface3} />,
          ...Object.values(eaten.filter((e) => e.date === d && e.time).reduce<Record<string, Eaten>>((acc, e) => {
            const k = `${e.time}${(e.nutrients.micro?.caffeine ?? 0) > 0 ? 'c' : ''}`;
            acc[k] = acc[k] ? { ...acc[k], nutrients: { ...acc[k].nutrients, kcal: acc[k].nutrients.kcal + e.nutrients.kcal } } : e;
            return acc;
          }, {})).map((e, j) => {
            const [hh, mm] = e.time!.split(':').map(Number);
            const h = hh + mm / 60 < T0 ? hh + mm / 60 + 24 : hh + mm / 60;
            const cx = TX(Math.min(h, T0 + span));
            return (e.nutrients.micro?.caffeine ?? 0) > 0
              ? <Path key={`c${d}${j}`} d={`M${cx} ${y - 5} L${cx + 4} ${y} L${cx} ${y + 5} L${cx - 4} ${y}Z`} fill={colors.surface} stroke={colors.text} strokeWidth={1.4} />
              : e.nutrients.kcal > 0 ? <Circle key={`f${d}${j}`} cx={cx} cy={y} r={2.2 + Math.sqrt(e.nutrients.kcal) / 7} fill={colors.cyan} stroke={colors.surface} strokeWidth={1.5} /> : null;
          }),
        ];
      })}
    </Svg>
  );
}
