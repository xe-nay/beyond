// The load, drawn: black metal with its weight in chrome. Plates slide onto the sleeve, dumbbells, kettlebells and
// fixed barbells carry their number, a machine's stack is lifted off the rest at its pin. The pictures come from
// 3D (pictures.ts): one camera for all of them, so along the bar is always the same way across the screen. All of it
// stands on the right of the card, close enough for the card to cut it; the writing has the left. A new weight is
// loaded afresh: every plate comes off and goes on again, a stack is set down and lifted.
import { Image } from 'expo-image';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, G, LinearGradient, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';

import type { LoadKind } from '../../catalog';
import { formatWeight, loadBarbell, toDisplay, type Plate } from '../../domain/plates';
import type { BarSetup, Unit } from '../../domain/types';
import { touch } from '../../sound';
import { fonts } from '../../theme';
import { BELL_RINGS, PIECES, PLATE_PICS, type Pic } from './pictures';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** Where on the card it begins, of its width: left of it is the writing. */
const FROM = 0.46;
/** One unit along the bar, on the screen. */
const AX = 0.766, AY = 0.1116;

export interface Load {
  kind: LoadKind | /** On a machine: the plates without a bar of a weight of its own. */ 'plates'; kg: number; unit: Unit; count: 1 | 2; bar?: BarSetup;
  /** A stack's weights in kg, lightest first. */
  stack?: number[];
}

/** A picture with its middle at x, y, `s` points to its unit. */
export function Piece({ pic, x, y, s }: { pic: Pic; x: number; y: number; s: number }) {
  return <Image source={pic.src} contentFit="fill" transition={0} style={{ position: 'absolute', left: x - (pic.w * s) / 2, top: y - (pic.h * s) / 2, width: pic.w * s, height: pic.h * s }} />;
}

/** Figures in chrome, their middle at the origin of `place`. */
function Chrome({ place, text, size }: { place: string; text: string; size: number }) {
  const draw = (fill: string, off: number) => <SvgText y={size * 0.355 + off} textAnchor="middle" fontSize={size} fontWeight="800" fontFamily={fonts.rounded} fill={fill}>{text}</SvgText>;
  return (
    <G transform={place}>
      <Defs>
        <LinearGradient id="chrome" gradientUnits="userSpaceOnUse" x1={0} y1={-size * 0.4} x2={0} y2={size * 0.4}>
          {([[0, '#FFFFFF'], [0.36, '#E3E9F1'], [0.52, '#95A0B0'], [0.6, '#F6F9FC'], [1, '#B4BECC']] as const).map(([at, c]) => <Stop key={at} offset={at} stopColor={c} />)}
        </LinearGradient>
      </Defs>
      {draw('#000', Math.max(0.6, size * 0.045))}{draw('url(#chrome)', 0)}
    </G>
  );
}
/** A soft shadow on the floor. */
const Shadow = ({ x, y, rx, ry }: { x: number; y: number; rx: number; ry: number }) => (
  <Svg style={{ position: 'absolute', left: x - rx, top: y - ry }} width={2 * rx} height={2 * ry} viewBox={`${-rx} ${-ry} ${2 * rx} ${2 * ry}`}>
    <Defs><RadialGradient id="shd"><Stop offset={0} stopColor="#000" stopOpacity={0.7} /><Stop offset={1} stopColor="#000" stopOpacity={0} /></RadialGradient></Defs>
    <Ellipse rx={rx} ry={ry} fill="url(#shd)" />
  </Svg>
);

// ---- moving in and out ----
/** Slides along the sleeve from its open end, lands, and settles with a small rebound. */
const land = (dx: number, dy: number, delay: number) => () => {
  'worklet';
  const home = (d: number) => withDelay(delay, withSequence(withTiming(0, { duration: 250, easing: Easing.bezier(0.45, 0, 0.75, 1) }), withTiming(d * 0.035, { duration: 60 }), withTiming(0, { duration: 90 })));
  return {
    initialValues: { opacity: 0, transform: [{ translateX: dx }, { translateY: dy }] },
    animations: { opacity: withDelay(delay, withTiming(1, { duration: 60 })), transform: [{ translateX: home(dx) }, { translateY: home(dy) }] },
  };
};
const leave = (dx: number, dy: number, ms: number) => () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] },
    animations: { opacity: withTiming(0, { duration: ms }), transform: [{ translateX: withTiming(dx, { duration: ms, easing: OUT }) }, { translateY: withTiming(dy, { duration: ms, easing: OUT }) }] },
  };
};
const come = (dx: number, delay: number) => () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateX: dx }] },
    animations: { opacity: withDelay(delay, withTiming(1, { duration: 160 })), transform: [{ translateX: withDelay(delay, withTiming(0, { duration: 370, easing: OUT })) }] },
  };
};

// ---- a bar and its plates ----
interface Size { w: number; h: number }
/** Where the sleeve ends, in units from where the plates begin. */
const SLEEVE = 3.12;
const PlateOnBar = memo(function PlateOnBar({ plate, unit, x, y, s, delay, still }: { plate: Plate; unit: Unit; x: number; y: number; s: number; delay: number; still: boolean }) {
  return (
    <Animated.View style={StyleSheet.absoluteFill} entering={still ? undefined : land(1.9 * AX * s, 1.9 * AY * s, delay)} exiting={still ? undefined : leave(1.4 * AX * s, 1.4 * AY * s, 210)}>
      <Piece pic={{ src: PLATE_PICS[unit][plate.weight].src, w: 2.4, h: 2.4 }} x={x} y={y} s={s} />
    </Animated.View>
  );
});
function BarArt({ load, w, h, still }: { load: Load; still: boolean } & Size) {
  // Points to the unit, and the place where the plates begin: a full plate just clear of the writing.
  const { unit } = load, s = Math.min(104, (h - 74) / 2.05), x0 = w * FROM + 0.68 * s, y0 = h * 0.45;
  const bar = load.kind === 'plates' ? 0 : load.bar!.kg, { perSide } = loadBarbell(toDisplay(load.kg, unit), unit, Math.round(toDisplay(bar, unit) * 10) / 10);
  // Many plates: each a little closer, so the last is still on the card.
  const room = (w - 34 - x0) / (AX * s);
  const thick = perSide.map((p) => PLATE_PICS[unit][p.weight].t), sum = (n: number) => thick.slice(0, n).reduce((x, t) => x + t, 0), close = Math.min(1, room / Math.max(0.01, sum(thick.length)));
  const a = sum(perSide.length) * close;
  // The sleeve comes out of the last plate.
  const face = useSharedValue(a);
  useEffect(() => { face.set(still ? a : withTiming(a, { duration: 340, easing: OUT })); }, [a, still, face]);
  const out = useAnimatedStyle(() => ({ transform: [{ translateX: face.get() * AX * s }, { translateY: face.get() * AY * s }] }));
  const at = (u: number) => ({ x: x0 + u * AX * s, y: y0 + u * AY * s });
  return (
    <>
      <Shadow x={x0 + 0.9 * s} y={y0 + 1.22 * s} rx={1.5 * s} ry={13} />
      <Piece pic={PIECES.barBack} {...at(-1)} s={s} />
      {perSide.map((plate, i) => <PlateOnBar key={`${load.kg}-${bar}-${i}`} plate={plate} unit={unit} {...at(sum(i) * close)} s={s} delay={90 + i * 75} still={still} />)}
      <Animated.View style={[StyleSheet.absoluteFill, out]}><Piece pic={PIECES.barFront} {...at(2)} s={s} /></Animated.View>
      <Piece pic={PIECES.barEnd} {...at(SLEEVE)} s={s} />
    </>
  );
}

// ---- dumbbells, fixed barbells, kettlebells ----
// Drawn size follows the weight, up to a point.
const cap = (kg: number) => Math.min(60, kg);
/** Points to the unit for a weight, where its number is (in units), how it lies there and how large it may be. */
const BELLS = {
  dumbbell: { pic: PIECES.dumbbell, s: (v: number) => 70 + v * 0.55, x: 0.937 * AX, y: 0.937 * AY, lie: '.643 -.133 0 .985', r: 0.28, foot: 0.62 },
  barbell: { pic: PIECES.fixed, s: (v: number) => 74 + v * 0.3, x: 1.99 * AX, y: 1.99 * AY, lie: '.643 -.133 0 .985', r: 0.35, foot: 0.86 },
  kettlebell: { pic: PIECES.kettlebell, s: (v: number) => 92 + v * 0.5, x: 0, y: 0.277, lie: '1 0 0 1', r: 0.29, foot: 0.87 },
};
/** Its middle on the card (of its width and height) and how large, one or two of them. A long bar's number stays on the card. */
const PLACES: Record<keyof typeof BELLS, [number, number, number][][]> = {
  dumbbell: [[[0.72, 0.5, 1.22]], [[0.69, 0.35, 1.06], [0.75, 0.68, 1.16]]],
  barbell: [[[0.44, 0.44, 1]], [[0.44, 0.44, 1]]],
  kettlebell: [[[0.72, 0.5, 1.12]], [[0.62, 0.38, 0.78], [0.79, 0.6, 0.88]]],
};
function Bell({ kind, kg, text, x, y, z, w, h }: { kind: keyof typeof BELLS; kg: number; text: string; x: number; y: number; z: number } & Size) {
  const b = BELLS[kind], s = b.s(cap(kg)) * z, size = b.r * s * (text.length > 3 ? 0.7 : text.length > 2 ? 0.92 : 1.2);
  const ring = BELL_RINGS[Math.max(0, Math.min(6, Math.round((kg - 8) / 4)))];
  return (
    <>
      <Shadow x={x} y={y + b.foot * s} rx={b.pic.w * s * 0.46} ry={11} />
      <Piece pic={b.pic} x={x} y={y} s={s} />
      {kind === 'kettlebell' && <Piece pic={{ ...b.pic, src: ring }} x={x} y={y} s={s} />}
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}><Chrome place={`matrix(${b.lie} ${x + b.x * s} ${y + b.y * s})`} text={text} size={size} /></Svg>
    </>
  );
}
function BellArt({ load, w, h, still }: { load: Load; still: boolean } & Size) {
  const { kg, count } = load, kind = load.kind === 'barbell' || load.kind === 'kettlebell' ? load.kind : 'dumbbell';
  const text = formatWeight(kg, load.unit), fit = Math.min(1, h / 330);
  // Heavier comes up from below, lighter down from above.
  const [was, setWas] = useState({ kg, up: true });
  const up = was.kg === kg ? was.up : kg > was.kg;
  if (was.kg !== kg) setWas({ kg, up });
  return PLACES[kind][count - 1].map(([x, y, z], i) => (
    <Animated.View key={`${text}-${i}`} style={StyleSheet.absoluteFill} entering={still ? undefined : come(up ? 130 : -130, i * 45)} exiting={still ? undefined : leave(up ? -70 : 70, 0, 170)}>
      <Bell kind={kind} kg={kg} text={text} x={x * w} y={y * h} z={z * fit} w={w} h={h} />
    </Animated.View>
  ));
}

// ---- a machine's stack ----
const SLABS = 16;
const NONE: number[] = [];
/** From one weight to the next, and how far the chosen ones are lifted off the rest, in units. */
const STEP = 0.158, LIFT = 0.24;
/** One weight of the stack: on when the pin is under it or lower. */
const Slab = memo(function Slab({ i, text, pin, up, x, y, s, w, h }: Size & { i: number; text: string; pin: SharedValue<number>; up: SharedValue<number>; x: number; y: number; s: number }) {
  const on = (v: number) => { 'worklet'; return Math.min(1, Math.max(0, v - i)); };
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: -LIFT * s * up.get() * on(pin.get()) }] }));
  const light = useAnimatedStyle(() => ({ opacity: on(pin.get()) }));
  const size = STEP * s * 0.82;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, rise]}>
      {/* The guide rods, seen where the slab above is lifted. */}
      {[-0.62, 0.62].map((u) => <View key={u} style={{ position: 'absolute', left: x + u * 0.849 * s - 2, top: y + (u * 0.177 - 0.066 - 0.34) * s, width: 4, height: 0.34 * s, backgroundColor: '#9AA4B2', borderLeftWidth: 1.2, borderLeftColor: '#E9EEF5' }} />)}
      <Piece pic={PIECES.slabOff} x={x} y={y} s={s} />
      <Animated.View style={[StyleSheet.absoluteFill, light]}><Piece pic={PIECES.slabOn} x={x} y={y} s={s} /></Animated.View>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}><Chrome place={`matrix(.849 .177 0 .942 ${x - 0.85 * s} ${y - 0.064 * s})`} text={text} size={size} /></Svg>
    </Animated.View>
  );
});
function StackArt({ load, w, h, still }: { load: Load; still: boolean } & Size) {
  const all = load.stack ?? NONE, { unit } = load;
  let at = 0;
  all.forEach((x, i) => { if (x <= load.kg + 0.001) at = i; });
  const from = Math.max(0, Math.min(all.length - SLABS, at - 10));
  const shown = useMemo(() => all.slice(from, from + SLABS), [all, from]);
  const n = Math.max(1, shown.length), units = (n - 1) * STEP + 0.72 + LIFT + 0.12, s = Math.min(100, (h - 66) / units, (w * 0.46) / 2), idx = at - from + 1;
  const pin = useSharedValue(idx);
  // Set down, the pin moved, and lifted again.
  const up = useSharedValue(1), last = useRef(at);
  useEffect(() => {
    if (last.current === at) { pin.set(idx); return; }
    last.current = at;
    if (still) { pin.set(idx); return; }
    up.set(withSequence(withTiming(0, { duration: 130 }), withDelay(170, withTiming(1, { duration: 300, easing: OUT }))));
    pin.set(withDelay(110, withTiming(idx, { duration: 220, easing: OUT })));
  }, [at, idx, still, pin, up]);
  const x = w - 0.9 * s, y0 = 46 + (h - 58 - units * s) / 2 + (0.36 + LIFT + 0.12) * s;
  const pinned = useAnimatedStyle(() => ({ transform: [{ translateY: ((pin.get() - 1) * STEP - LIFT * up.get()) * s }] }));
  return (
    <>
      <Shadow x={x} y={y0 + ((n - 1) * STEP + 0.2) * s} rx={1.35 * s} ry={0.42 * s} />
      {/* From the floor up: each covers the top of the one under it. */}
      {shown.map((kg, i) => <Slab key={kg} i={i} text={formatWeight(kg, unit)} pin={pin} up={up} x={x} y={y0 + i * STEP * s} s={s} w={w} h={h} />).reverse()}
      <Animated.View style={[StyleSheet.absoluteFill, pinned]}><Piece pic={PIECES.pin} x={x + 0.36 * s} y={y0 + 0.182 * s} s={s} /></Animated.View>
    </>
  );
}

/** The load on a card of `w` × `h` points. */
export const LoadArt = memo(function LoadArt({ load, w, h }: { load: Load } & Size) {
  const still = useReducedMotion();
  const plates = load.kind === 'plates' || (load.kind === 'barbell' && !!load.bar && !load.bar.fixed);
  // Heard once, as the new load comes to rest; one changed again before then puts it off.
  const heard = useRef(load.kg);
  useEffect(() => {
    if (heard.current === load.kg) return;
    const t = setTimeout(() => { heard.current = load.kg; touch('clank'); }, 270);
    return () => clearTimeout(t);
  }, [load.kg]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {plates ? <BarArt load={load} w={w} h={h} still={still} /> : load.kind === 'stack' ? <StackArt load={load} w={w} h={h} still={still} /> : <BellArt load={load} w={w} h={h} still={still} />}
    </View>
  );
}, (a, b) => a.w === b.w && a.h === b.h && (['kind', 'kg', 'unit', 'count', 'bar', 'stack'] as const).every((x) => a.load[x] === b.load[x]));
