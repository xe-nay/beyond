// No weight to draw: the body is the load. What the exercise works, large and lit, standing in a ring on the
// floor that counts: a light for each rep, or each 5 seconds of a hold, the planned range marked. Added weight
// is what it stands on: its plates lie in the ring, heaviest at the bottom, and lift the body, so nothing covers
// it. A band is stretched behind. During a rest the ring's lights come back one by one.
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, G, LinearGradient as Shade, Path, RadialGradient, Stop } from 'react-native-svg';

import { anatomy } from '../../domain/anatomy';
import { addedPlates, type Plate } from '../../domain/plates';
import type { Exercise, Unit } from '../../domain/types';
import { AnatomyBody, focusBox } from '../AnatomyBody';
import { Pressed } from './LoadArt';

const RING = { x: 187.5, y: 206, rx: 150, ry: 25 };
/** The plates lying in the ring, from the floor up: how wide each is, where its top is and how thick it is. */
function podium(plates: Plate[]) {
  const thick = plates.map((p) => 10 + 14 * p.thickness), squeeze = Math.min(1, 64 / Math.max(1, thick.reduce((a, b) => a + b, 0)));
  let y = RING.y;
  return plates.map((plate, i) => { const t = thick[i] * squeeze, rx = 70 + 56 * plate.height; y -= t; return { plate, t, rx, ry: rx / 6, y }; });
}
/** A plate lying flat, its weight on the edge in front. The top one is open in the middle, where the body stands. */
function Lying({ plate, t, rx, ry, y, top }: ReturnType<typeof podium>[number] & { top: boolean }) {
  const x = RING.x, wall = `M${x - rx} ${y}V${y + t}A${rx} ${ry} 0 0 0 ${x + rx} ${y + t}V${y}A${rx} ${ry} 0 0 1 ${x - rx} ${y}Z`;
  return (
    <G>
      <Path d={wall} fill={plate.color} /><Path d={wall} fill="url(#round)" />
      {top ? <Ellipse cx={x} cy={y} rx={rx} ry={ry} fill="url(#open)" /> : <><Ellipse cx={x} cy={y} rx={rx} ry={ry} fill={plate.color} /><Ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#000" fillOpacity={0.3} /></>}
      <Path d={`M${x - rx} ${y}A${rx} ${ry} 0 0 0 ${x + rx} ${y}`} fill="none" stroke="#fff" strokeOpacity={0.45} strokeWidth={1.2} />
      <Pressed place={`translate(${x} ${y + ry + t / 2})`} text={String(plate.weight)} size={Math.min(17, t * 0.9)} on={plate.color} />
    </G>
  );
}
/** Light i of n around the ring, from the front; the ones at the front are drawn over the body. */
function light(i: number, n: number) {
  const gap = n > 1 ? Math.min(0.32, 2.4 / n) : 0.02;
  const a = Math.PI / 2 + ((i + gap / 2) * 2 * Math.PI) / n, b = Math.PI / 2 + ((i + 1 - gap / 2) * 2 * Math.PI) / n;
  const at = (t: number) => `${(RING.x + RING.rx * Math.cos(t)).toFixed(1)} ${(RING.y + RING.ry * Math.sin(t)).toFixed(1)}`;
  return { d: `M${at(a)}A${RING.rx} ${RING.ry} 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b)}`, front: Math.sin((a + b) / 2) > 0 };
}

export const BodyArt = memo(function BodyArt({ e, attachment, sex, w, h, tint, count, lo, hi, per, addedKg, unit, band, fast }: {
  e: Exercise; attachment?: string; sex: 'male' | 'female'; w: number; h: number; tint: string;
  /** What the ring shows now (reps or seconds), the planned range, and how many each light stands for. */
  count: number; lo: number; hi: number; per: 1 | 5;
  addedKg: number; unit: Unit; band: boolean;
  /** A wheel is spinning past weights: the plates change without coming in. */
  fast?: boolean;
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
  const stand = podium(addedPlates(addedKg, unit).plates), top = stand[stand.length - 1];
  // Plates put on by hand come in anew; in a fast spin the ones there change.
  const [landed, setLanded] = useState({ kg: addedKg, key: addedKg });
  if (landed.kg !== addedKg) setLanded({ kg: addedKg, key: fast ? landed.key : addedKg });
  const figure = useMemo(() => a && focus && <AnatomyBody parts={a.parts} sex={sex} view={focus.view} box={focus.box} width={bodyW * k} height={bodyH * k} />, [a, focus, sex, k]);
  // The body's lower end: the floor, or the plates it stands on, where it is drawn as much smaller.
  const ends = top ? top.y + 10 : bodyH, left = (w - 375 * k) / 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, top: (h - 250 * k) / 2, width: 375 * k, height: 250 * k }}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 250">
        <Defs><RadialGradient id="glow"><Stop offset={0} stopColor={tint} stopOpacity={0.34} /><Stop offset={1} stopColor={tint} stopOpacity={0} /></RadialGradient></Defs>
        <Ellipse cx={RING.x} cy={RING.y} rx={178} ry={42} fill="url(#glow)" />
        {ring(false)}
        {top && <Ellipse cx={RING.x} cy={top.y} rx={top.rx} ry={top.ry} fill={top.plate.color} fillOpacity={0.7} />}
        {band && <G fill="none" strokeLinecap="round">
          {([['#000', 0.35, 20], [tint, 0.55, 15], ['#fff', 0.32, 2.6]] as const).map(([c, o, s]) => <Path key={s} d="M-14 138C60 118 118 116 187 116S315 118 389 138" stroke={c} strokeOpacity={o} strokeWidth={s} />)}
        </G>}
      </Svg>
      {figure && (
        <View style={{ position: 'absolute', left: ((375 - bodyW) / 2) * k, top: 0, width: bodyW * k, height: bodyH * k, transformOrigin: 'top', transform: [{ scale: ends / bodyH }] }}>
          {figure}
        </View>
      )}
      {/* The body fades into the floor, well past the card's width so the shade has no sides. */}
      <LinearGradient colors={['rgba(9,14,25,0)', 'rgba(9,14,25,0.95)', 'rgba(9,14,25,0.95)', 'rgba(9,14,25,0)']} locations={[0, 0.8, 0.86, 1]} style={{ position: 'absolute', left: -left - w, width: 3 * w, top: ends * 0.55 * k, height: ends * 0.56 * k }} />
      {top && (
        <Animated.View key={landed.key} entering={still || fast ? undefined : FadeInDown.duration(260)} style={StyleSheet.absoluteFill}>
          <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 250">
            <Defs>
              <Shade id="round" x1="0" y1="0" x2="1" y2="0"><Stop offset={0} stopColor="#000" stopOpacity={0.7} /><Stop offset={0.3} stopColor="#fff" stopOpacity={0.22} /><Stop offset={0.55} stopColor="#000" stopOpacity={0.05} /><Stop offset={1} stopColor="#000" stopOpacity={0.72} /></Shade>
              <RadialGradient id="open"><Stop offset={0.35} stopColor={top.plate.color} stopOpacity={0} /><Stop offset={1} stopColor={top.plate.color} stopOpacity={0.95} /></RadialGradient>
            </Defs>
            {stand.map((p, n) => <Lying key={n} {...p} top={p === top} />)}
          </Svg>
        </Animated.View>
      )}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 250">{ring(true)}</Svg>
    </View>
  );
});
