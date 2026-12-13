import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { byId } from '../src/catalog';
import { Button, Card, Press, Row, Segmented, T } from '../src/components/ui';
import { median, sameContext, type SiteChange } from '../src/domain/body';
import { formatWeight } from '../src/domain/plates';
import { BODY_REGIONS, regionEvidence, type BodyRegion, type RegionEvidence, type Stream } from '../src/domain/evidence';
import { regionSuggestion } from '../src/domain/coach';
import { dayLabel } from '../src/meals';
import { today, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

const STREAMS: { key: 'size' | 'performance' | 'training' | 'photos'; label: string; color: string }[] = [
  { key: 'size', label: 'Size', color: colors.cyan },
  { key: 'performance', label: 'Performance', color: colors.cyan },
  { key: 'training', label: 'Training', color: colors.steel },
  { key: 'photos', label: 'Photos', color: colors.steel },
];
const READING = { agree: 'Agree', mixed: 'Mixed', insufficient: 'Not enough to say' } as const;

/** Four dots: a dot is filled when the stream has data in the window. Availability, not strength. */
function Dots({ e }: { e: RegionEvidence }) {
  return (
    <View accessible accessibilityLabel={`Data available: ${STREAMS.filter((s) => (e[s.key] as Stream).available).map((s) => s.label).join(', ') || 'none'}`}>
    <Row gap={5}>
      {STREAMS.map((s) => {
        const on = (e[s.key] as Stream).available;
        return <View key={s.key} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? s.color : 'transparent', borderWidth: 1.5, borderColor: on ? s.color : colors.surface3 }} />;
      })}
    </Row>
    </View>
  );
}

/** A site's readings: each reading a faint dot, the median of each day joined, the error band around the first. */
function SiteChart({ change, width }: { change: SiteChange; width: number }) {
  const s = useStore();
  // Only the readings the change was judged on: same site, side and context as the latest one.
  const last = s.body.find((e) => e.date === change.last.date)?.sites?.find((r) => r.site === change.site && r.side === change.side);
  const rows = s.body.flatMap((e) => (e.sites ?? []).filter((r) => r.site === change.site && r.side === change.side && e.date >= change.first.date && e.date <= change.last.date && (!last || sameContext(r, { protocol: last.protocol, instrument: last.instrument, measurer: last.measurer }))).map((r) => ({ date: e.date, values: r.values })));
  const all = rows.flatMap((r) => r.values);
  const band = change.limit ?? 0;
  const lo = Math.min(...all, change.first.cm - band) - 0.2, hi = Math.max(...all, change.first.cm + band) + 0.2;
  const d0 = Date.parse(change.first.date), d1 = Math.max(d0 + 1, Date.parse(change.last.date));
  const X = (d: string) => 30 + ((Date.parse(d) - d0) / (d1 - d0)) * (width - 40);
  const Y = (v: number) => 8 + ((hi - v) / (hi - lo)) * 96;
  return (
    <Svg width={width} height={120} accessibilityLabel={`${change.side === 'center' ? '' : `${change.side} side, `}from ${change.first.cm} to ${change.last.cm} centimetres. ${change.why}.`}>
      {change.limit !== null && <Rect x={30} y={Y(change.first.cm + band)} width={width - 40} height={Y(change.first.cm - band) - Y(change.first.cm + band)} fill={alpha(colors.steel, 0.16)} />}
      <Line x1={30} x2={width - 10} y1={Y(change.first.cm)} y2={Y(change.first.cm)} stroke={colors.steel} strokeDasharray="3 3" />
      {rows.flatMap((r) => r.values.map((v, i) => <Circle key={`${r.date}-${i}`} cx={X(r.date)} cy={Y(v)} r={2.2} fill={colors.cyan} fillOpacity={0.5} />))}
      <Path d={rows.map((r, i) => `${i ? 'L' : 'M'}${X(r.date)} ${Y(median(r.values)!)}`).join(' ')} stroke={colors.cyan} strokeWidth={2} fill="none" />
      <SvgText x={26} y={Y(change.first.cm) + 4} fill={colors.faint} fontSize={10} textAnchor="end">{change.first.cm.toFixed(1)}</SvgText>
      <SvgText x={30} y={118} fill={colors.faint} fontSize={10}>{dayLabel(change.first.date)}</SvgText>
      <SvgText x={width - 10} y={118} fill={colors.faint} fontSize={10} textAnchor="end">{dayLabel(change.last.date)}</SvgText>
    </Svg>
  );
}

/**
 * Body evidence (Progress › Body Studio): per region, what each kind of evidence shows on its own, and a
 * suggestion for the coach to review. No score, no muscle percentage, no body-fat estimate.
 */
export default function BodyEvidence() {
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const [weeks, setWeeks] = useState(8);
  const [open, setOpen] = useState<BodyRegion | null>(null);
  const to = today();
  const from = useMemo(() => { const d = new Date(`${to}T12:00:00`); d.setDate(d.getDate() - weeks * 7 + 1); return today(d); }, [to, weeks]);
  const list = useMemo(() => BODY_REGIONS.map((r) => regionEvidence(r.id, { body: s.body, sessions: s.sessions, photoSessions: s.photoSessions, byId, profileUse: s.profileUse }, from, to)), [s.body, s.sessions, s.photoSessions, s.profileUse, from, to]);
  if (s.bodyPrefs.hide.evidence) return <View style={{ flex: 1, padding: space.xxl, justifyContent: 'center' }}><T v="footnote" color={colors.dim}>Body evidence is turned off in Body Studio settings.</T></View>;

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 120 }}>
      <Segmented options={[{ value: 4, label: '4 weeks' }, { value: 8, label: '8 weeks' }, { value: 12, label: '12 weeks' }]} value={weeks} onChange={setWeeks} />
      <Row gap={space.md} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
        {STREAMS.map((x) => <Row key={x.key} gap={4}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: x.color }} /><T v="footnote" color={colors.dim}>{x.label}</T></Row>)}
      </Row>
      <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>A filled dot means there is data, not that it is strong evidence.</T>
      {list.map((e) => {
        const def = BODY_REGIONS.find((r) => r.id === e.region)!;
        const isOpen = open === e.region;
        const sug = regionSuggestion(e, { sessions: s.sessions, checks: s.checks, byId, profileUse: s.profileUse }, def.trains, to);
        return (
          <Card key={e.region} onPress={() => setOpen(isOpen ? null : e.region)} style={[{ gap: space.sm }, isOpen && { borderWidth: 1, borderColor: alpha(colors.cyan, 0.4) }]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="headline">{def.name}</T>
              <Row gap={space.sm}><Dots e={e} /><T v="footnote" color={e.reading === 'insufficient' ? colors.faint : colors.cyan}>{READING[e.reading]}</T></Row>
            </Row>
            {isOpen && (
              <View style={{ gap: space.sm }}>
                {STREAMS.map((x) => {
                  const st = e[x.key] as Stream;
                  return (
                    <Row key={x.key} style={{ justifyContent: 'space-between', minHeight: 28 }}>
                      <T v="label" color={colors.dim}>{x.label}</T>
                      <T v="label" color={st.available ? colors.text : colors.faint} style={{ flexShrink: 1, textAlign: 'right' }}>{st.detail}</T>
                    </Row>
                  );
                })}
                {e.size.changes.map((c) => (
                  <View key={`${c.site}${c.side}`} style={styles.site}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T v="caption" color={colors.dim}>{c.side === 'center' ? def.name : `${c.side === 'left' ? 'Left' : 'Right'}`}</T>
                      <T v="label">{c.first.cm.toFixed(1)} → {c.last.cm.toFixed(1)} cm ({c.delta > 0 ? '+' : ''}{c.delta.toFixed(1)})</T>
                    </Row>
                    {c.first.date !== c.last.date && <SiteChart change={c} width={width - space.lg * 4 - space.md * 2} />}
                    <T v="footnote" color={colors.dim}>{c.why}. A girth includes bone, muscle, water and fat: not muscle alone.</T>
                  </View>
                ))}
                {e.performance.exercises.map((x) => (
                  <Row key={x.exerciseId} style={{ justifyContent: 'space-between' }}>
                    <T v="footnote" color={colors.dim} numberOfLines={1} style={{ flex: 1 }}>{byId[x.exerciseId]?.name ?? x.exerciseId}</T>
                    <T v="footnote">{formatWeight(x.first, s.profile.unit)} → {formatWeight(x.last, s.profile.unit)} {s.profile.unit} est.</T>
                  </Row>
                ))}
                <View style={[styles.next, { gap: space.sm }]}>
                  <T v="caption" color={colors.cyan}>Suggestion for your coach review</T>
                  <T v="label">{sug.text}</T>
                  <T v="caption" color={colors.dim}>What would change this</T>
                  {sug.changes.map((c) => <T key={c} v="footnote" color={colors.dim}>· {c}</T>)}
                  <T v="footnote" color={colors.faint}>Nothing changes in your plan from here: decisions are made and confirmed in the coach review.</T>
                  <Button small kind="secondary" title="Volume targets" onPress={() => router.push('/volume-targets')} />
                </View>
              </View>
            )}
          </Card>
        );
      })}
      <Press onPress={() => router.push('/measure')} style={styles.cta} label="Measure"><T v="headline" color={colors.cyan}>Measure (optional)</T></Press>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  site: { backgroundColor: colors.surface2, borderRadius: radius.md, padding: space.md, gap: space.xs },
  next: { backgroundColor: alpha(colors.cyan, 0.08), borderRadius: radius.md, padding: space.md },
  cta: { minHeight: 52, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
