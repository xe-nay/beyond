// The load, drawn: black metal with its weight in chrome. Plates slide onto the sleeve, dumbbells, kettlebells and
// fixed barbells carry their number, a machine's stack is lifted off the rest at its pin. The pictures come from
// 3D (pictures.ts): one camera for all of them, so along the bar is always the same way across the screen. All of it
// stands on the right of the card, inside its edges whatever the weight; the writing has the left. A new weight is
// loaded afresh: every plate comes off and goes on again, a stack is set down and lifted.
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
import { Picture } from './Picture';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** Its room on a card of w × h: right of the writing, under the buttons, clear of the edges. */
const roomOf = (w: number, h: number) => { const l = w * 0.46 + 4, r = w - 14, t = 50, b = h - 16; return { l, r, t, b, w: r - l, h: b - t }; };
/** One unit along the bar, on the screen. */
const AX = 0.766, AY = 0.1116;

export interface Load {
  kind: LoadKind | /** On a machine: the plates without a bar of a weight of its own. */ 'plates'; kg: number; unit: Unit; count: 1 | 2; bar?: BarSetup;
  /** A stack's weights in kg, lightest first. */
  stack?: number[];
}

/** A picture with its middle at x, y, `s` points to its unit. */
export function Piece({ pic, x, y, s }: { pic: Pic; x: number; y: number; s: number }) {
  return <Picture src={pic.src} style={{ position: 'absolute', left: x - (pic.w * s) / 2, top: y - (pic.h * s) / 2, width: pic.w * s, height: pic.h * s }} />;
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
/** In units: how far a full plate reaches to the left and to the right of its place on the bar, how much sleeve is left past the last plate, and the least there is of it. */
const LEFT = 0.66, RIGHT = 0.88, PAST = 0.5, STUB = 1.5;
/** Points to the unit: the most, and what many plates may shrink it to before they close up instead. */
const BAR = { most: 104, least: 78 };
/** The places of the plates along the bar, `close` 1 apart as they are, and all of it in units across the card, from the first plate's edge to the last one's or the sleeve's end. */
function along(plates: { t: number; r: number }[], close: number) {
  const at = plates.map((_, i) => plates.slice(0, i).reduce((x, p) => x + p.t, 0) * close), a = plates.reduce((x, p) => x + p.t, 0) * close, end = Math.max(STUB, a + PAST);
  return { at, a, end, left: LEFT * Math.max(0.3, ...plates.map((p) => p.r)), right: Math.max(end * AX + 0.08, ...plates.map((p, i) => at[i] * AX + RIGHT * p.r)) };
}
const PlateOnBar = memo(function PlateOnBar({ plate, unit, x, y, s, delay, still }: { plate: Plate; unit: Unit; x: number; y: number; s: number; delay: number; still: boolean }) {
  return (
    <Animated.View style={StyleSheet.absoluteFill} entering={still ? undefined : land(1.9 * AX * s, 1.9 * AY * s, delay)} exiting={still ? undefined : leave(1.4 * AX * s, 1.4 * AY * s, 210)}>
      <Piece pic={{ src: PLATE_PICS[unit][plate.weight].src, w: 2.4, h: 2.4 }} x={x} y={y} s={s} />
    </Animated.View>
  );
});
function BarArt({ load, w, h, still }: { load: Load; still: boolean } & Size) {
  const { unit } = load, room = roomOf(w, h), bar = load.kind === 'plates' ? 0 : load.bar!.kg;
  const { perSide } = loadBarbell(toDisplay(load.kg, unit), unit, Math.round(toDisplay(bar, unit) * 10) / 10);
  // As large as all of it fits between the writing and the edge; many plates close up before they get too small.
  const pics = perSide.map((p) => PLATE_PICS[unit][p.weight]), most = Math.min(BAR.most, room.h / 2.1), size = (c: number) => { const l = along(pics, c); return Math.min(most, room.w / (l.left + l.right)); };
  let close = 1;
  while (close > 0.2 && size(close) < Math.min(most, BAR.least)) close -= 0.05;
  const s = size(close), { at: places, a, end, right } = along(pics, close), x0 = room.r - right * s, y0 = room.t + room.h * 0.44;
  // The sleeve comes out of the last plate.
  const face = useSharedValue(a);
  useEffect(() => { face.set(still ? a : withTiming(a, { duration: 340, easing: OUT })); }, [a, still, face]);
  const out = useAnimatedStyle(() => ({ transform: [{ translateX: face.get() * AX * s }, { translateY: face.get() * AY * s }] }));
  const at = (u: number) => ({ x: x0 + u * AX * s, y: y0 + u * AY * s }), cut = at(end - 0.1).x;
  return (
    <>
      <Shadow x={(room.l + room.r) / 2} y={y0 + 1.22 * s} rx={room.w / 2} ry={13} />
      {/* Both pictures of the bar run on past its end: cut there, under the end's own picture. */}
      <View style={[styles.cut, { width: cut, height: h }]}><Piece pic={PIECES.barBack} {...at(-1)} s={s} /></View>
      {perSide.map((plate, i) => <PlateOnBar key={`${load.kg}-${bar}-${i}`} plate={plate} unit={unit} {...at(places[i])} s={s} delay={90 + i * 75} still={still} />)}
      <View style={[styles.cut, { width: cut, height: h }]}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: w, height: h }, out]}><Piece pic={PIECES.barFront} {...at(2)} s={s} /></Animated.View>
      </View>
      <Piece pic={PIECES.barEnd} {...at(end)} s={s} />
    </>
  );
}

// ---- dumbbells, fixed barbells, kettlebells ----
/** The number's place on it (in units), how it lies there and how large it may be; and half its width and height as drawn. */
const BELLS = {
  dumbbell: { pic: PIECES.dumbbell, x: 0.937 * AX, y: 0.937 * AY, lie: '.643 -.133 0 .985', r: 0.28, rx: 1.02, ry: 0.62 },
  barbell: { pic: PIECES.fixed, x: 1.99 * AX, y: 1.99 * AY, lie: '.643 -.133 0 .985', r: 0.35, rx: 1.88, ry: 0.84 },
  kettlebell: { pic: PIECES.kettlebell, x: 0, y: 0.277, lie: '1 0 0 1', r: 0.29, rx: 0.63, ry: 0.88 },
};
/** Drawn size follows the weight: the heaviest fills its room, the lightest is this much of it. */
const LIGHT = 0.7, HEAVY = 60;
/** Where one or two of them stand and how large: always inside the room. Only a long bar's far end runs under the writing. */
export function bellsOf(kind: keyof typeof BELLS, kg: number, count: 1 | 2, w: number, h: number): { x: number; y: number; s: number }[] {
  const { rx, ry } = BELLS[kind], room = roomOf(w, h), size = LIGHT + (1 - LIGHT) * Math.min(1, kg / HEAVY), mid = room.t + room.h * 0.47;
  if (kind === 'barbell') { const s = Math.min(94, room.h / (2 * ry)) * size; return [{ x: room.r - rx * s, y: mid, s }]; }
  if (count === 1) { const s = Math.min(room.w / (2 * rx), (room.h * 0.86) / (2 * ry)) * size; return [{ x: (room.l + room.r) / 2, y: mid, s }]; }
  // Two: the nearer one lower and to the right, a little over the other. In half widths and heights: how far apart.
  const dx = kind === 'dumbbell' ? 0.16 : 0.9, dy = kind === 'dumbbell' ? 2.02 : 0.95, s = Math.min(room.w / (rx * (2 + dx)), room.h / (ry * (2 + dy))) * size;
  const cx = (room.l + room.r) / 2, cy = (room.t + room.b) / 2;
  return [-0.5, 0.5].map((k) => ({ x: cx + k * dx * rx * s, y: cy + k * dy * ry * s, s }));
}
function Bell({ kind, kg, text, x, y, s, w, h }: { kind: keyof typeof BELLS; kg: number; text: string; x: number; y: number; s: number } & Size) {
  const b = BELLS[kind], size = b.r * s * (text.length > 3 ? 0.7 : text.length > 2 ? 0.92 : 1.2);
  const ring = BELL_RINGS[Math.max(0, Math.min(6, Math.round((kg - 8) / 4)))];
  return (
    <>
      <Shadow x={x} y={y + (b.ry + 0.02) * s} rx={b.rx * s} ry={11} />
      <Piece pic={b.pic} x={x} y={y} s={s} />
      {kind === 'kettlebell' && <Piece pic={{ ...b.pic, src: ring }} x={x} y={y} s={s} />}
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}><Chrome place={`matrix(${b.lie} ${x + b.x * s} ${y + b.y * s})`} text={text} size={size} /></Svg>
    </>
  );
}
function BellArt({ load, w, h, still }: { load: Load; still: boolean } & Size) {
  const { kg, count } = load, kind = load.kind === 'barbell' || load.kind === 'kettlebell' ? load.kind : 'dumbbell';
  const text = formatWeight(kg, load.unit);
  // Heavier comes up from below, lighter down from above.
  const [was, setWas] = useState({ kg, up: true });
  const up = was.kg === kg ? was.up : kg > was.kg;
  if (was.kg !== kg) setWas({ kg, up });
  return bellsOf(kind, kg, count, w, h).map((at, i) => (
    <Animated.View key={`${text}-${i}`} style={StyleSheet.absoluteFill} entering={still ? undefined : come(up ? 130 : -130, i * 45)} exiting={still ? undefined : leave(up ? -70 : 70, 0, 170)}>
      <Bell kind={kind} kg={kg} text={text} {...at} w={w} h={h} />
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
  const n = Math.max(1, shown.length), units = (n - 1) * STEP + 0.72 + LIFT + 0.12, room = roomOf(w, h), s = Math.min(room.h / units, room.w / 2.22), idx = at - from + 1;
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
  const x = room.r - 1.11 * s, y0 = room.t + (room.h - units * s) / 2 + (0.36 + LIFT + 0.12) * s;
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

const styles = StyleSheet.create({ cut: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' } });
