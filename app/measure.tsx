import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Mark, Words } from '../src/components/Charts';
import { Field, Panel } from '../src/components/Panel';
import { Button, Card, Press, Row, Screen, Segmented, T, tap, Toggle } from '../src/components/ui';
import { GUIDED, median, protocolOf, readReadings, SITES, spreadOf, thirdSuggested } from '../src/domain/body';
import type { BodySite, SiteReading } from '../src/domain/types';
import { today, useStore } from '../src/store';
import { colors, space, type } from '../src/theme';

type Side = SiteReading['side'];
const key = (site: BodySite, side: Side) => `${site}|${side}`;

/** The picture of the body, and where the tape goes round it: the middle, half the width of the ring, how far it leans (degrees); the sided ones on his right, the other side is the mirror of it. */
const PIC = { w: 600, h: 970 };
type Ring = [x: number, y: number, rx: number, lean?: number];
const TAPE: Record<'male' | 'female', { src: number; mid: number; ring: Partial<Record<BodySite, Ring>> }> = {
  male: { src: require('../assets/yond/measure.webp'), mid: 300, ring: {
    shoulders: [300, 222, 196], chest: [300, 262, 132], waist: [300, 378, 84], 'waist-iliac': [300, 424, 86], arm: [118, 296, 38, 38], 'arm-flexed': [146, 258, 44, 38], forearm: [70, 364, 30, 15], thigh: [220, 556, 56, 6], calf: [191, 760, 42, 4] } },
  female: { src: require('../assets/yond/measure-f.webp'), mid: 301, ring: {
    shoulders: [301, 236, 138], chest: [301, 292, 84], waist: [301, 370, 64], 'waist-iliac': [301, 412, 80], arm: [146, 288, 27, 36], 'arm-flexed': [166, 258, 31, 36], forearm: [114, 356, 23, 14], thigh: [228, 552, 50, 5], calf: [200, 722, 35, 3] } },
};

/** His body with the tape round every site you can measure: behind him it is dim. Chrome where it is measured, red where you are. A touch picks the nearest. */
function Figure({ sites, done, open, onPick, width, sex }: { sites: typeof GUIDED; sex: 'male' | 'female'; done: Set<string>; open: string; onPick: (k: string) => void; width: number }) {
  const { src, mid, ring } = TAPE[sex], height = (width * PIC.h) / PIC.w, by = width / PIC.w;
  const rings = sites.flatMap((g) => { const r = ring[g.site]; return r ? g.sides.map((side) => ({ k: key(g.site, side), x: side === 'left' ? 2 * mid - r[0] : r[0], y: r[1], rx: r[2], lean: (side === 'left' ? -1 : 1) * (r[3] ?? 0) })) : []; });
  const pick = (x: number, y: number) => { const far = (r: (typeof rings)[number]) => Math.hypot(Math.max(0, Math.abs(r.x * by - x) - r.rx * by * 0.7), (r.y * by - y) * 1.5); onPick([...rings].sort((a, b) => far(a) - far(b))[0].k); };
  return (
    <Pressable accessible={false} importantForAccessibility="no-hide-descendants" onPress={(e) => { tap(); pick(e.nativeEvent.locationX, e.nativeEvent.locationY); }} style={{ width, height, alignSelf: 'center' }}>
      <Image source={src} contentFit="fill" style={StyleSheet.absoluteFill} accessible={false} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={width} height={height} viewBox={`0 0 ${PIC.w} ${PIC.h}`}>
          {rings.sort((a, b) => Number(a.k === open) - Number(b.k === open)).map(({ k, x, y, rx, lean }) => {
            const on = k === open, tone = on ? colors.accent : done.has(k) ? '#FFFFFF' : '#AEB9C4', ry = Math.max(7, rx * 0.17), front = `M${-rx} 0A${rx} ${ry} 0 0 0 ${rx} 0`;
            return (
              <G key={k} transform={`translate(${x} ${y}) rotate(${lean})`}>
                <Path d={`M${-rx} 0A${rx} ${ry} 0 0 1 ${rx} 0`} stroke={tone} strokeOpacity={on ? 0.45 : 0.16} strokeWidth={on ? 4 : 2} fill="none" />
                {on && <Path d={front} stroke={tone} strokeOpacity={0.22} strokeWidth={24} strokeLinecap="round" fill="none" />}
                <Path d={front} stroke={tone} strokeOpacity={on || done.has(k) ? 1 : 0.55} strokeWidth={on ? 9 : done.has(k) ? 6 : 2.5} fill="none" />
                {on && <Path d={front} stroke="#FFD9D3" strokeWidth={2} fill="none" />}
              </G>
            );
          })}
        </Svg>
      </View>
    </Pressable>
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
  const { width, height } = useWindowDimensions();
  const sex = s.profile.sex === 'female' ? 'female' : 'male';
  const [date] = useState(today);
  const [measurer, setMeasurer] = useState<'self' | 'helper'>('self');
  const [instrument, setInstrument] = useState('Tape');
  const [before, setBefore] = useState(true);
  const [open, setOpen] = useState<string>(key('shoulders', 'center'));
  const [typed, setTyped] = useState<Record<string, string[]>>({});
  const [peek, setPeek] = useState<Record<string, boolean>>({});
  const [optional, setOptional] = useState(false);
  const threshold = s.bodyPrefs.thirdReadingCm;
  const sites = GUIDED.filter((g) => optional || !g.optional);
  const valuesOf = (k: string) => (typed[k] ?? []).flatMap((t) => readReadings(t, 5, 250));
  const done = new Set(Object.keys(typed).filter((k) => valuesOf(k).length > 0));
  const last = (site: BodySite, side: Side) => [...s.body].filter((b) => b.date < date).reverse().map((b) => b.sites?.find((r) => r.site === site && r.side === side)).find(Boolean);
  const [osite, oside] = open.split('|') as [BodySite, Side];
  const cur = valuesOf(open);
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

  const name = (site: BodySite, side: Side) => `${side === 'center' ? '' : side === 'left' ? 'Left ' : 'Right '}${side === 'center' ? SITES.find((x) => x.id === site)!.name : SITES.find((x) => x.id === site)!.name.toLowerCase()}`;
  const prev = last(osite, oside), other = !!prev && (prev.protocol !== protocolOf(osite).id || prev.instrument !== instrument || prev.measurer !== measurer);
  const tall = Math.min(width * 0.86, (height * 0.52 * PIC.w) / PIC.h);
  return (
    <Screen style={{ gap: space.lg }}>
      {/* Him, as tall as the screen allows, and what you are measuring. */}
      <View style={{ marginHorizontal: -space.lg, marginTop: -space.sm }}>
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%"><Defs><RadialGradient id="behind" cx="50%" cy="42%" r="56%"><Stop offset="0" stopColor="#5A1410" stopOpacity={0.7} /><Stop offset="1" stopColor="#000000" stopOpacity={0} /></RadialGradient></Defs><Rect width="100%" height="100%" fill="url(#behind)" /></Svg>
        <Figure sites={sites} sex={sex} width={tall} done={done} open={open} onPick={setOpen} />
        <View pointerEvents="none" style={{ position: 'absolute', left: space.lg, right: space.lg, top: 0, flexDirection: 'row', justifyContent: 'space-between' }}><T v="footnote" color={colors.dim}>Right</T><T v="footnote" color={colors.dim}>Left</T></View>
      </View>
      <Card style={{ gap: space.md }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <T v="title" style={{ flex: 1 }}>{name(osite, oside)}</T>
          {cur.length > 0 && <T style={styles.value}>{median(cur)!.toFixed(1)}<T v="footnote" color={colors.dim}> cm</T></T>}
        </Row>
        <T v="footnote" color={colors.dim}>{protocolOf(osite).how}</T>
        <Row gap={space.sm}>
          {[0, 1, 2].filter((i) => i < 2 || thirdSuggested(cur, threshold) || (typed[open]?.length ?? 0) > 2).map((i) => (
            <View key={i} style={{ flex: 1, gap: 4 }}>
              <T v="footnote" color={colors.dim}>{i === 0 ? 'First' : i === 1 ? 'Again' : 'Once more'}</T>
              <Field value={typed[open]?.[i] ?? ''} onChangeText={(t) => { const arr = [...(typed[open] ?? [])]; arr[i] = t; setTyped({ ...typed, [open]: arr }); }}
                keyboardType="decimal-pad" placeholder="cm" placeholderTextColor={colors.faint} style={styles.reading} accessibilityLabel={`Reading ${i + 1} in centimetres`} />
            </View>
          ))}
        </Row>
        {cur.length >= 2 && <DotPlot values={cur} width={width - space.lg * 4} />}
        {cur.length >= 2 && (
          <T v="footnote" color={thirdSuggested(cur, threshold) && cur.length === 2 ? colors.amber : colors.dim}>
            {spreadOf(cur)!.toFixed(1)} cm apart{thirdSuggested(cur, threshold) && cur.length === 2 ? ': a third reading is suggested. You can save as it is.' : ''}
          </T>
        )}
        {prev && (cur.length >= 2 || peek[open]
          ? <T v="footnote" color={colors.dim}>Last time {median(prev.values)!.toFixed(1)} cm{other ? ', taken another way' : ''}</T>
          : <Press onPress={() => setPeek({ ...peek, [open]: true })} hitSlop={8} style={{ alignSelf: 'flex-start' }}><T v="footnote" color={colors.cyan}>Show last time</T></Press>)}
      </Card>
      <View>
        {sites.map((g) => (
          <Row key={g.site} gap={space.sm} style={{ minHeight: 52 }}>
            <T v="callout" style={{ flex: 1 }} numberOfLines={1}>{SITES.find((x) => x.id === g.site)!.name}</T>
            {g.sides.map((side) => {
              const k = key(g.site, side), v = done.has(k) ? median(valuesOf(k))!.toFixed(1) : null;
              return (
                <Press key={k} onPress={() => setOpen(k)} label={`${name(g.site, side)}${v ? `, ${v} cm` : ', not measured'}`} style={{ width: g.sides.length === 1 ? 152 : 72, height: 44 }}>
                  <Panel tone={open === k ? 'live' : 'quiet'} corner={10} side={g.sides.length === 1 ? 'all' : side === 'left' ? 'left' : 'right'} />
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T style={{ ...type.num, fontSize: 15, fontWeight: '600', color: v ? colors.text : colors.dim }}>{v ?? (side === 'center' ? '–' : side === 'left' ? 'Left' : 'Right')}</T></View>
                </Press>
              );
            })}
          </Row>
        ))}
        <Row style={{ justifyContent: 'space-between', minHeight: 52 }}><T v="callout" color={colors.dim}>Flexed arm and hip bone too</T><Toggle value={optional} onChange={setOptional} label="Flexed arm and hip bone too" /></Row>
      </View>
      <View style={{ gap: space.sm }}>
        <Segmented options={[{ value: 'self', label: 'By myself' }, { value: 'helper', label: 'With a helper' }]} value={measurer} onChange={setMeasurer} />
        <Segmented options={[{ value: 1, label: 'Before training' }, { value: 0, label: 'Any time' }]} value={before ? 1 : 0} onChange={(v) => setBefore(v === 1)} />
        <Field value={instrument} onChangeText={setInstrument} placeholder="Which tape" placeholderTextColor={colors.faint} style={styles.input} accessibilityLabel="Which tape" />
        <T v="footnote" color={colors.dim}>A tape that doesn’t stretch, snug, at the end of a normal breath out. Another tape is not compared.</T>
      </View>
      <Button icon="checkmark" title={done.size ? `Save ${done.size} ${done.size === 1 ? 'site' : 'sites'}` : 'Close'} onPress={save} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { backgroundColor: colors.surface2, color: colors.text, paddingHorizontal: space.md, paddingVertical: 12, fontSize: 16 },
  reading: { backgroundColor: colors.surface2, color: colors.text, height: 56, textAlign: 'center', ...type.num, fontSize: 24, fontWeight: '600' },
  value: { ...type.num, fontSize: 32, lineHeight: 36, fontWeight: '700' },
});
