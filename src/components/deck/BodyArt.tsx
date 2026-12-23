// No weight to draw: the body is the load. What the exercise works, large and lit, standing in a ring on the
// floor that counts: a light for each rep, or each 5 seconds of a hold, the planned range marked. Added weight
// hangs on a chain; a band is stretched behind. During a rest the ring's lights come back one by one.
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { anatomy } from '../../domain/anatomy';
import { loadBarbell, toDisplay } from '../../domain/plates';
import type { Exercise, Unit } from '../../domain/types';
import { AnatomyBody, focusBox } from '../AnatomyBody';
import { Box, plateSize, PlateDisc } from './LoadArt';

const RING = { x: 187.5, y: 206, rx: 150, ry: 25 };
/** Light i of n around the ring, from the front; the ones at the front are drawn over the body. */
function light(i: number, n: number) {
  const gap = n > 1 ? Math.min(0.32, 2.4 / n) : 0.02;
  const a = Math.PI / 2 + ((i + gap / 2) * 2 * Math.PI) / n, b = Math.PI / 2 + ((i + 1 - gap / 2) * 2 * Math.PI) / n;
  const at = (t: number) => `${(RING.x + RING.rx * Math.cos(t)).toFixed(1)} ${(RING.y + RING.ry * Math.sin(t)).toFixed(1)}`;
  return { d: `M${at(a)}A${RING.rx} ${RING.ry} 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b)}`, front: Math.sin((a + b) / 2) > 0 };
}

export const BodyArt = memo(function BodyArt({ e, attachment, sex, w, h, tint, count, lo, hi, per, addedKg, unit, band }: {
  e: Exercise; attachment?: string; sex: 'male' | 'female'; w: number; h: number; tint: string;
  /** What the ring shows now (reps or seconds), the planned range, and how many each light stands for. */
  count: number; lo: number; hi: number; per: 1 | 5;
  addedKg: number; unit: Unit; band: boolean;
}) {
  const still = useReducedMotion();
  const k = Math.min(w / 375, h / 250);
  const a = useMemo(() => anatomy(e, attachment), [e, attachment]);
  const bodyW = 330, bodyH = 238;
  const focus = useMemo(() => (a ? focusBox(a.parts, sex, bodyW / bodyH) : null), [a, sex]);
  const n = Math.min(60, Math.max(1, Math.ceil(Math.max(hi, count) / per)));
  const on = Math.min(n, Math.floor(count / per));
  const lights = Array.from({ length: n }, (_, i) => ({ ...light(i, n), on: i < on, aim: i + 1 >= Math.ceil(lo / per) && i + 1 <= Math.ceil(hi / per) }));
  const ring = (front: boolean) => lights.filter((x) => x.front === front).map((x, i) => (
    <Path key={i} d={x.d} fill="none" stroke={x.on ? tint : '#fff'} strokeOpacity={x.on ? 1 : x.aim ? 0.34 : 0.13} strokeWidth={front ? 7 : 4} />
  ));
  // Added weight as up to three small plates on a belt chain.
  const plates = addedKg > 0 ? loadBarbell(toDisplay(addedKg * 2, unit), unit, 0).perSide.slice(0, 3).map((p) => ({ p, r: Math.max(26, 48 * p.height), t: plateSize(p).t * 0.8 })) : [];
  let x = -plates.reduce((s, p) => s + p.t + 1, 0) / 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: (w - 375 * k) / 2, top: (h - 250 * k) / 2, width: 375 * k, height: 250 * k }}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 250">
        <Defs><RadialGradient id="glow"><Stop offset={0} stopColor={tint} stopOpacity={0.34} /><Stop offset={1} stopColor={tint} stopOpacity={0} /></RadialGradient></Defs>
        <Ellipse cx={RING.x} cy={RING.y} rx={178} ry={42} fill="url(#glow)" />
        {ring(false)}
        {band && <G fill="none" strokeLinecap="round">
          {([['#000', 0.35, 20], [tint, 0.55, 15], ['#fff', 0.32, 2.6]] as const).map(([c, o, s]) => <Path key={s} d="M-14 138C60 118 118 116 187 116S315 118 389 138" stroke={c} strokeOpacity={o} strokeWidth={s} />)}
        </G>}
      </Svg>
      {a && focus && (
        <View style={{ position: 'absolute', left: ((375 - bodyW) / 2) * k, top: 0, width: bodyW * k, height: bodyH * k }}>
          <AnatomyBody parts={a.parts} sex={sex} view={focus.view} box={focus.box} width={bodyW * k} height={bodyH * k} />
          {/* The body fades into the floor. */}
          <LinearGradient colors={['rgba(9,14,25,0)', 'rgba(9,14,25,0.95)']} locations={[0.55, 1]} style={StyleSheet.absoluteFill} />
        </View>
      )}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 250">{ring(true)}</Svg>
      {plates.length > 0 && (
        <Animated.View key={addedKg} entering={still ? undefined : FadeInUp.duration(320)} style={StyleSheet.absoluteFill}>
          <Box x={130} y={140} w={115} h={110} k={k}>
            {(['#0a0d13', '#c4ccd8'] as const).map((c, i) => <Path key={c} d="M150 142Q160 168 187 176M225 142Q215 168 187 176" fill="none" stroke={c} strokeWidth={i ? 4 : 7} strokeDasharray={i ? '5 3.4' : undefined} strokeLinecap="round" />)}
            <G transform="translate(187 198)">{plates.map((p, i) => { const at = x; x += p.t + 1; return <PlateDisc key={i} a={at} plate={p.p} r={p.r} t={p.t} text />; })}</G>
          </Box>
        </Animated.View>
      )}
    </View>
  );
});
