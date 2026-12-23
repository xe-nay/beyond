// No weight to draw: the body is the load. The athlete, black chrome with a red visor, does the exercise's movement
// over a ring on the floor that counts: a light for each rep, or each 5 seconds of a hold, the planned range marked.
// Added weight hangs from a leather belt on its chain where they hang or dip, and stands beside them otherwise. A
// band is stretched behind. A hold is held still; with reduced motion so is everything.
import { Image } from 'expo-image';
import { memo, useEffect } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeInDown, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { movementOf } from '../../domain/movement';
import { addedPlates, type Plate } from '../../domain/plates';
import type { Exercise, Unit } from '../../domain/types';
import { Piece, Shadow } from './LoadArt';
import { MOVES, PIECES, PLATE_PICS } from './pictures';

const RING = { x: 187.5, y: 206, rx: 158, ry: 26 };
/** Light i of n around the ring, from the front; the ones at the front are drawn over the body. */
function light(i: number, n: number) {
  const gap = n > 1 ? Math.min(0.32, 2.4 / n) : 0.02;
  const a = Math.PI / 2 + ((i + gap / 2) * 2 * Math.PI) / n, b = Math.PI / 2 + ((i + 1 - gap / 2) * 2 * Math.PI) / n;
  const at = (t: number) => `${(RING.x + RING.rx * Math.cos(t)).toFixed(1)} ${(RING.y + RING.ry * Math.sin(t)).toFixed(1)}`;
  return { d: `M${at(a)}A${RING.rx} ${RING.ry} 0 ${b - a > Math.PI ? 1 : 0} 1 ${at(b)}`, front: Math.sin((a + b) / 2) > 0 };
}

/** The frames of a movement side by side behind a window as wide as one of them. */
function Strip({ src, n, frame, w, h }: { src: number; n: number; frame: SharedValue<number>; w: number; h: number }) {
  const at = useAnimatedStyle(() => ({ transform: [{ translateX: -frame.get() * w }] }));
  return (
    <View style={{ position: 'absolute', width: w, height: h, overflow: 'hidden' }}>
      <Animated.View style={[{ width: w * n, height: h }, at]}><Image source={src} contentFit="fill" transition={0} allowDownscaling={false} style={{ width: w * n, height: h }} /></Animated.View>
    </View>
  );
}

/** Plates on the belt's chain, the heaviest behind, moving with the hips. */
function Hanging({ plates, unit, at, frame, w, h, s }: { plates: Plate[]; unit: Unit; at: [number, number][]; frame: SharedValue<number>; w: number; h: number; s: number }) {
  const go = useAnimatedStyle(() => { const [x, y] = at[frame.get()] ?? at[0]; return { transform: [{ translateX: x * w }, { translateY: y * h + 1.6 * s }] }; });
  const pics = plates.map((p) => PLATE_PICS[unit][p.weight]);
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, go]}>
      {pics.map((p, i) => <Piece key={i} pic={{ ...PIECES.chain, src: p.hang }} x={0.482 * s * pics.slice(i + 1).reduce((t, q) => t + q.t, 0)} y={0} s={s} />)}
      <Piece pic={PIECES.chain} x={0} y={0} s={s} />
    </Animated.View>
  );
}

export const BodyArt = memo(function BodyArt({ e, w, h, tint, count, lo, hi, per, addedKg, unit, band, hidden }: {
  e: Exercise; w: number; h: number; tint: string;
  /** What the ring shows now (reps or seconds), the planned range, and how many each light stands for. */
  count: number; lo: number; hi: number; per: 1 | 5;
  addedKg: number; unit: Unit; band: boolean;
  /** Out of sight (the card is turned over, the rest is on top): the movement stops where it is. */
  hidden?: boolean;
}) {
  const reduced = useReducedMotion();
  const k = Math.min(w / 375, h / 250);
  const { move, hold } = movementOf(e), m = MOVES[move], still = reduced || per === 5 || m.n === 1;
  // One rep, a rest, and again. The frames already slow down at both ends.
  const t = useSharedValue(0);
  useEffect(() => {
    if (hidden) { cancelAnimation(t); return; }
    if (still) { t.set(per === 5 ? hold : reduced ? 0.5 : 0); return; }
    const go = { duration: 72 * m.n, easing: Easing.linear };
    t.set(0);
    t.set(withRepeat(withSequence(withDelay(900, withTiming(1, go)), withDelay(220, withTiming(0, go))), -1));
  }, [hidden, still, per, hold, reduced, m, t]);
  const last = m.n - 1, frame = useDerivedValue(() => Math.round(t.get() * last));

  const n = Math.min(60, Math.max(1, Math.ceil(Math.max(hi, count) / per)));
  const on = Math.min(n, Math.floor(count / per));
  const lights = Array.from({ length: n }, (_, i) => ({ ...light(i, n), on: i < on, aim: i + 1 >= Math.ceil(lo / per) && i + 1 <= Math.ceil(hi / per) }));
  const ring = (front: boolean) => lights.filter((x) => x.front === front).map((x, i) => (
    <Path key={i} d={x.d} fill="none" stroke={x.on ? tint : '#fff'} strokeOpacity={x.on ? 1 : x.aim ? 0.34 : 0.13} strokeWidth={front ? 7 : 4} />
  ));

  const added = addedPlates(addedKg, unit).plates, belt = added.length > 0 ? m.belt : undefined, beside = added.length > 0 && !belt;
  // As large as fits: standing in the ring, or hanging over it. Weights beside the athlete take their room on the right.
  const above = m.floor ?? 1, room = beside ? 262 : 366;
  const fit = Math.min(room / m.w, (m.floor === null ? 226 : RING.y + 2) / (above * m.h));
  const pw = PixelRatio.roundToNearestPixel(m.w * fit * k), ph = m.h * fit * k;
  const left = ((beside ? 150 : RING.x) * k) - pw / 2, top = m.floor === null ? 0 : RING.y * k - above * ph;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: (w - 375 * k) / 2, top: (h - 250 * k) / 2, width: 375 * k, height: 250 * k }}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 250">
        <Defs><RadialGradient id="glow"><Stop offset={0} stopColor={tint} stopOpacity={0.3} /><Stop offset={1} stopColor={tint} stopOpacity={0} /></RadialGradient></Defs>
        <Ellipse cx={RING.x} cy={RING.y} rx={184} ry={42} fill="url(#glow)" />
        {ring(false)}
        {band && <G fill="none" strokeLinecap="round">
          {([['#000', 0.35, 20], [tint, 0.55, 15], ['#fff', 0.32, 2.6]] as const).map(([c, o, s]) => <Path key={s} d="M-14 138C60 118 118 116 187 116S315 118 389 138" stroke={c} strokeOpacity={o} strokeWidth={s} />)}
        </G>}
      </Svg>
      {m.floor !== null && <Shadow k={k} x={(left + pw / 2) / k} y={RING.y + 4} rx={(pw / k) * 0.46} ry={17} />}
      <View style={{ position: 'absolute', left, top, width: pw, height: ph }}>
        <Strip key={move} src={m.src} n={m.n} frame={frame} w={pw} h={ph} />
        {belt && <Strip src={belt.src} n={m.n} frame={frame} w={pw} h={ph} />}
        {belt && <Hanging plates={added} unit={unit} at={belt.at} frame={frame} w={pw} h={ph} s={0.2 * fit * k} />}
      </View>
      {beside && (
        <Animated.View key={addedKg} entering={reduced ? undefined : FadeInDown.duration(260)} style={StyleSheet.absoluteFill}>
          {added.map((p, i) => {
            const pic = PLATE_PICS[unit][p.weight], s = 36, a = added.slice(0, i).reduce((x, q) => x + PLATE_PICS[unit][q.weight].t, 0) * Math.min(1, 1.6 / added.reduce((x, q) => x + PLATE_PICS[unit][q.weight].t, 0));
            // Each stands on the floor: a smaller one lower.
            return <Piece key={i} pic={{ src: pic.src, w: 2.4, h: 2.4 }} x={(312 + a * 0.766 * s) * k} y={(RING.y + 14 - s * p.height + a * 0.1116 * s) * k} s={s * k} />;
          })}
        </Animated.View>
      )}
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 375 250">{ring(true)}</Svg>
    </View>
  );
});
