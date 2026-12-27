import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Ellipse, Line, Path } from 'react-native-svg';

import { PlateBody } from '../src/components/AnatomyBody';
import { Mark, Words } from '../src/components/Charts';
import { Icon } from '../src/components/Icon';
import { Field } from '../src/components/Panel';
import { Button, Card, Chip, Press, Row, Screen, T, Toggle } from '../src/components/ui';
import { GUIDED, median, protocolOf, readReadings, SITES, spreadOf, thirdSuggested } from '../src/domain/body';
import type { BodySite, SiteReading } from '../src/domain/types';
import { dayLabel } from '../src/meals';
import { today, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

type Side = SiteReading['side'];
const key = (site: BodySite, side: Side) => `${site}|${side}`;

// Where each site's tape ring sits on his body (viewBox 0 0 100 200), per side.
const RING: Partial<Record<BodySite, { y: number; x: Partial<Record<Side, number>>; rx: number }>> = {
  shoulders: { y: 44, x: { center: 50 }, rx: 27 },
  chest: { y: 52, x: { center: 50 }, rx: 17 },
  arm: { y: 64, x: { left: 72.5, right: 27.5 }, rx: 5.5 },
  'arm-flexed': { y: 58, x: { left: 71.5, right: 28.5 }, rx: 5.5 },
  forearm: { y: 77, x: { left: 77, right: 23 }, rx: 5.5 },
  waist: { y: 75, x: { center: 50 }, rx: 14 },
  'waist-iliac': { y: 86, x: { center: 50 }, rx: 16.5 },
  thigh: { y: 109, x: { left: 61, right: 39 }, rx: 8.5 },
  calf: { y: 151, x: { left: 61, right: 39 }, rx: 6.5 },
};

const NONE = () => undefined;
/** His body from the front with a tape ring for every site: lime when done today, cyan for the one open. */
function Figure({ done, open, onPick, width, sex }: { sex: 'male' | 'female'; done: Set<string>; open: string | null; onPick: (site: BodySite, side: Side) => void; width: number }) {
  const h = width * 2;
  return (
    <View style={{ width, height: h, alignItems: 'center' }}>
    <PlateBody level={NONE} sex={sex} view="front" height={h} />
    <Svg width={width} height={h} viewBox="0 0 100 200" style={StyleSheet.absoluteFill}>
      {Object.entries(RING).flatMap(([site, r]) => Object.entries(r!.x).map(([side, x]) => {
        const k = key(site as BodySite, side as Side);
        const tone = done.has(k) ? colors.lime : open === k ? colors.cyan : alpha(colors.steel, 0.7);
        return (
          <Ellipse key={k} cx={x} cy={r!.y} rx={r!.rx} ry={2.2} fill="transparent" stroke={tone} strokeWidth={open === k ? 1.6 : 1.1} strokeDasharray={done.has(k) || open === k ? undefined : '1.6 1.6'}
            onPress={() => onPick(site as BodySite, side as Side)} />
        );
      }))}
      <Words x={2} y={198} fill={colors.faint} fontSize={5}>your right</Words>
      <Words x={98} y={198} fill={colors.faint} fontSize={5} textAnchor="end">your left</Words>
    </Svg>
    </View>
  );
}

/** Readings as dots on a number line, the median as a diamond, the spread as a bracket. */
function DotPlot({ values, width }: { values: number[]; width: number }) {
  if (!values.length) return null;
  const lo = Math.min(...values) - 0.3, hi = Math.max(...values) + 0.3;
  const X = (v: number) => 12 + ((v - lo) / (hi - lo)) * (width - 24);
  const m = median(values)!;
  return (
    <Svg width={width} height={54} accessibilityLabel={`Readings ${values.join(', ')}; median ${m.toFixed(1)}`}>
      <Line x1={12} x2={width - 12} y1={30} y2={30} stroke={colors.surface3} strokeWidth={2} />
      {values.length > 1 && <Line x1={X(Math.min(...values))} x2={X(Math.max(...values))} y1={12} y2={12} stroke={colors.lime} strokeOpacity={0.6} strokeWidth={3} />}
      {values.map((v, i) => <Mark key={i} x={X(v)} y={30} r={5} fill={colors.cyan} />)}
      <Path d={`M${X(m)} 22 l6 8 -6 8 -6 -8z`} fill="#ffffff" />
      <Words x={X(Math.min(...values))} y={50} fill={colors.faint} fontSize={10} textAnchor="middle">{Math.min(...values).toFixed(1)}</Words>
      {values.length > 1 && <Words x={X(Math.max(...values))} y={50} fill={colors.faint} fontSize={10} textAnchor="middle">{Math.max(...values).toFixed(1)}</Words>}
    </Svg>
  );
}

/**
 * Guided measurements, optional (nothing here is needed for photos or weight). One site at a time, two
 * readings with the tape put back in between, the last value hidden until both are in, a third suggested
 * only when the two differ by more than the setting. Every reading is kept; nothing is prefilled or dropped.
 */
export default function Measure() {
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const sex = s.profile.sex === 'female' ? 'female' : 'male';
  const [date] = useState(today);
  const [measurer, setMeasurer] = useState<'self' | 'helper'>('self');
  const [instrument, setInstrument] = useState('Tape');
  const [before, setBefore] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [typed, setTyped] = useState<Record<string, string[]>>({});
  const [peek, setPeek] = useState<Record<string, boolean>>({});
  const [optional, setOptional] = useState(false);
  const threshold = s.bodyPrefs.thirdReadingCm;
  const sites = GUIDED.filter((g) => optional || !g.optional);
  const valuesOf = (k: string) => (typed[k] ?? []).flatMap((t) => readReadings(t, 5, 250));
  const done = new Set(Object.keys(typed).filter((k) => valuesOf(k).length > 0));
  const last = (site: BodySite, side: Side) => [...s.body].filter((b) => b.date < date).reverse().map((b) => b.sites?.find((r) => r.site === site && r.side === side)).find(Boolean);
  const [osite, oside] = (open ?? '|').split('|') as [BodySite, Side];
  const cur = open ? valuesOf(open) : [];
  const save = () => {
    const readings: SiteReading[] = Object.keys(typed).flatMap((k) => {
      const [site, side] = k.split('|') as [BodySite, Side];
      const values = valuesOf(k);
      return values.length ? [{ site, side, values, protocol: protocolOf(site).id, instrument, measurer }] : [];
    });
    if (!readings.length) return router.back();
    s.saveReadings(date, readings, before ? 'Before training' : null);
    router.back();
  };

  return (
    <Screen style={{ gap: space.md }}>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <Chip label={dayLabel(date)} />
        <Chip label={before ? 'Before training' : 'Any time'} active={before} onPress={() => setBefore(!before)} />
        <Chip label={measurer === 'self' ? 'By myself' : 'With a helper'} onPress={() => setMeasurer(measurer === 'self' ? 'helper' : 'self')} />
      </Row>
      <Field value={instrument} onChangeText={setInstrument} placeholder="Tape (name it: readings with another tape are not compared)" placeholderTextColor={colors.faint} style={styles.input} />
      <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <Figure sex={sex} width={Math.min(150, width * 0.38)} done={done} open={open} onPick={(site, side) => setOpen(key(site, side))} />
        <View style={{ flex: 1, gap: space.sm }}>
          <T v="caption" color={colors.dim}>Tap a ring, or pick below</T>
          <T v="headline">{done.size} {done.size === 1 ? 'site' : 'sites'} today</T>
          <Row style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.dim}>Optional sites</T><Toggle value={optional} onChange={setOptional} /></Row>
          <T v="footnote" color={colors.faint}>Non-stretch tape, snug on the skin without pressing in, read at the end of a normal breath out.</T>
        </View>
      </Card>
      {sites.map((g) => (
        <View key={g.site} style={{ gap: space.sm }}>
          <Row gap={space.sm}>
            {g.sides.map((side) => {
              const k = key(g.site, side);
              return (
                <Press key={k} onPress={() => setOpen(open === k ? null : k)} style={[styles.site, open === k && { borderColor: colors.cyan }, done.has(k) && { borderColor: alpha(colors.lime, 0.5) }]} label={`${SITES.find((x) => x.id === g.site)!.name}${side === 'center' ? '' : `, ${side}`}`}>
                  <Icon name="ruler.fill" size={14} color={done.has(k) ? colors.lime : colors.cyan} />
                  <T v="label" style={{ flex: 1 }} numberOfLines={2}>{side === 'center' ? '' : side === 'left' ? 'L · ' : 'R · '}{SITES.find((x) => x.id === g.site)!.name}</T>
                  {done.has(k) && <T v="footnote" color={colors.lime}>{median(valuesOf(k))!.toFixed(1)}</T>}
                </Press>
              );
            })}
          </Row>
          {g.sides.some((side) => open === key(g.site, side)) && (
            <Card style={{ gap: space.sm }}>
              <T v="footnote" color={colors.dim}>{protocolOf(osite).how}</T>
              {[0, 1, 2].filter((i) => i < 2 || thirdSuggested(cur, threshold) || (typed[open!]?.length ?? 0) > 2).map((i) => (
                <Row key={i} style={{ justifyContent: 'space-between' }}>
                  <T v="label">Reading {i + 1}{i === 2 ? ' (suggested)' : ''}</T>
                  <Field value={typed[open!]?.[i] ?? ''} onChangeText={(t) => { const arr = [...(typed[open!] ?? [])]; arr[i] = t; setTyped({ ...typed, [open!]: arr }); }}
                    keyboardType="decimal-pad" placeholder="cm" placeholderTextColor={colors.faint} style={[styles.input, { width: 110, textAlign: 'center' }]} accessibilityLabel={`Reading ${i + 1} in centimetres`} />
                </Row>
              ))}
              <DotPlot values={cur} width={width - space.lg * 4} />
              {cur.length >= 2 && (
                <T v="footnote" color={thirdSuggested(cur, threshold) && cur.length === 2 ? colors.amber : colors.dim}>
                  Median {median(cur)!.toFixed(1)} cm · spread {spreadOf(cur)!.toFixed(1)} cm{thirdSuggested(cur, threshold) && cur.length === 2 ? ` · more than ${threshold.toFixed(1)} cm apart: a third reading is suggested (you can save as it is)` : ''}
                </T>
              )}
              {(() => {
                const prev = last(osite, oside);
                if (!prev) return <T v="footnote" color={colors.faint}>No earlier reading at this site.</T>;
                return cur.length >= 2 || peek[open!]
                  ? <T v="footnote" color={colors.faint}>Last time: {median(prev.values)!.toFixed(1)} cm{prev.protocol !== protocolOf(osite).id || prev.instrument !== instrument || prev.measurer !== measurer ? ' (taken another way: another method, tape or person, so not compared)' : ''}</T>
                  : <Press onPress={() => setPeek({ ...peek, [open!]: true })}><T v="footnote" color={colors.cyan}>Last time is hidden until both readings are in (to avoid aiming for it). Show anyway</T></Press>;
              })()}
            </Card>
          )}
        </View>
      ))}
      <Button kind="lime" icon="checkmark" title={done.size ? `Save ${done.size} ${done.size === 1 ? 'site' : 'sites'}` : 'Close'} onPress={save} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { backgroundColor: colors.surface2, borderRadius: radius.sm, color: colors.text, paddingHorizontal: space.md, paddingVertical: 12, fontSize: 16 },
  site: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: space.md, borderWidth: 1, borderColor: 'transparent' },
});
