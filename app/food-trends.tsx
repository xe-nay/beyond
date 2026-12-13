import { useRouter } from 'expo-router';
import { ScrollView, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Line, Path, Pattern, Rect, Text as SvgText } from 'react-native-svg';

import { Button, Card, Row, T } from '../src/components/ui';
import { addDays } from '../src/domain/dates';
import { dayStatus, intakeMean, weightTrend } from '../src/domain/energy';
import { formatWeight } from '../src/domain/plates';
import { today, useStore } from '../src/store';
import { colors, space } from '../src/theme';

/**
 * The last 14 days: confirmed complete days as solid bars, partial days striped, days with nothing logged as
 * an empty slot with "?". The average uses confirmed days only, and says how many. Weigh-ins on a trend line.
 */
export default function FoodTrends() {
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const to = today();
  const from = addDays(to, -13);
  const days = Array.from({ length: 14 }, (_, i) => addDays(from, i));
  const w = intakeMean(s.entries, s.foodDays, from, to);
  const trend = weightTrend(s.body, from, to);
  const W = width - space.lg * 4, H = 140, bw = (W - 13 * 4) / 14;
  const kcal = (d: string) => s.entries.filter((e) => e.date === d).reduce((n, e) => n + e.nutrients.kcal, 0);
  const max = Math.max(s.targets.kcal * 1.15, ...days.map(kcal));
  const Y = (v: number) => H - 18 - (v / max) * (H - 28);
  const weighs = s.body.filter((b) => b.weightKg !== null && b.date >= from && b.date <= to);
  const lo = Math.min(...weighs.map((b) => b.weightKg!), Infinity), hi = Math.max(...weighs.map((b) => b.weightKg!), -Infinity);
  const X = (d: string) => 8 + (days.indexOf(d) / 13) * (W - 16);
  const WY = (v: number) => 70 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * 56;
  const unit = s.profile.unit;

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
      <Card style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="caption" color={colors.dim}>14 days · complete days only</T>
          <T v="caption" color={w.complete >= 10 ? colors.lime : colors.amber}>{w.complete} / 14 complete</T>
        </Row>
        <T v="title">{w.mean ? `${w.mean.kcal.toLocaleString()} kcal a day` : 'No complete day yet'}</T>
        {w.mean && <T v="footnote" color={colors.dim}>Average of {w.complete} confirmed days · protein {w.mean.protein} g · {w.partial} partial and {w.missing} empty days left out, not counted as zero</T>}
        <Svg width={W} height={H} accessibilityLabel={`Daily calories over 14 days: ${w.complete} complete, ${w.partial} partial, ${w.missing} with nothing logged.`}>
          <Defs>
            <Pattern id="stripe" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><Rect width={3} height={6} fill={colors.cyan} /></Pattern>
            <Pattern id="hatch" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><Rect width={1.4} height={6} fill={colors.steel} fillOpacity={0.5} /></Pattern>
          </Defs>
          <Line x1={0} x2={W} y1={Y(s.targets.kcal)} y2={Y(s.targets.kcal)} stroke={colors.lime} strokeDasharray="4 4" strokeOpacity={0.7} />
          <SvgText x={W} y={Y(s.targets.kcal) - 4} fill={colors.lime} fontSize={10} textAnchor="end">target {s.targets.kcal.toLocaleString()}</SvgText>
          {days.map((d, i) => {
            const x = i * (bw + 4), st = dayStatus(d, s.entries, s.foodDays), v = kcal(d);
            if (st === 'missing') return [<Rect key={d} x={x} y={Y(s.targets.kcal)} width={bw} height={H - 18 - Y(s.targets.kcal)} rx={4} fill="url(#hatch)" stroke={colors.surface3} strokeDasharray="3 2" />,
              <SvgText key={`${d}q`} x={x + bw / 2} y={(Y(s.targets.kcal) + H - 18) / 2 + 4} fill={colors.steel} fontSize={12} fontWeight="700" textAnchor="middle">?</SvgText>];
            return <Rect key={d} x={x} y={Y(v)} width={bw} height={H - 18 - Y(v)} rx={4} fill={st === 'complete' ? colors.cyan : 'url(#stripe)'} opacity={st === 'complete' ? 1 : 0.7} />;
          })}
          {days.map((d, i) => i % 2 === 0 && <SvgText key={`l${d}`} x={i * (bw + 4) + bw / 2} y={H - 4} fill={colors.faint} fontSize={9} textAnchor="middle">{Number(d.slice(8))}</SvgText>)}
        </Svg>
      </Card>
      <Card style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="caption" color={colors.dim}>Weight trend</T>
          <T v="caption" color={trend.weighIns >= 8 ? colors.lime : colors.amber}>{trend.weighIns} / 14 weigh-ins</T>
        </Row>
        <T v="title">{trend.kgPerWeek === null ? 'Not enough weigh-ins' : `${trend.kgPerWeek < 0 ? '−' : '+'}${formatWeight(Math.abs(trend.kgPerWeek), unit)} ${unit} a week`}</T>
        {weighs.length > 0 && (
          <Svg width={W} height={84} accessibilityLabel={`${weighs.length} weigh-ins in 14 days`}>
            {days.filter((d) => !weighs.some((b) => b.date === d)).map((d) => <Line key={d} x1={X(d)} x2={X(d)} y1={72} y2={80} stroke={colors.surface3} strokeWidth={2} />)}
            {weighs.length > 1 && trend.kgPerWeek !== null && <Path d={`M${X(weighs[0].date)} ${WY(weighs[0].weightKg!)} L${X(weighs[weighs.length - 1].date)} ${WY(weighs[0].weightKg! + (trend.kgPerWeek / 7) * (days.indexOf(weighs[weighs.length - 1].date) - days.indexOf(weighs[0].date)))}`} stroke={colors.lime} strokeWidth={3} strokeLinecap="round" />}
            {weighs.map((b) => <Circle key={b.id} cx={X(b.date)} cy={WY(b.weightKg!)} r={3.5} fill={colors.surface} stroke={colors.lime} strokeWidth={1.8} />)}
          </Svg>
        )}
        <T v="footnote" color={colors.faint}>Grey ticks are days without a weigh-in. Day-to-day weight moves with water and food; only the trend over weeks is read.</T>
      </Card>
      <Button kind="secondary" icon="slider.horizontal.3" title="Review targets" onPress={() => router.push('/target-review')} />
    </ScrollView>
  );
}
