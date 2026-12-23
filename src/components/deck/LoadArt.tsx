// The load, drawn: plates in the competition colours sliding onto the sleeve, dumbbells, kettlebells and fixed
// barbells with their weight on them, the machine's own stack with its pin. Every round thing is a circle seen
// at an angle. A change of weight moves only what changes. During a rest `f` runs from 0 to 1 and the next load
// puts itself together on the UI thread: plates arrive one after another and the last lands as the rest ends.
import { memo, useEffect, useMemo, useRef, type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

import type { LoadKind } from '../../catalog';
import { formatWeight, loadBarbell, toDisplay, type Plate } from '../../domain/plates';
import type { BarSetup, Unit } from '../../domain/types';
import { touch } from '../../sound';
import { colors, fonts } from '../../theme';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** The drawings' own space: 375 × 250 points, fitted into the room there is. */
const W = 375, H = 250;
const AXIS = 122;
/** How flat a circle looks from the side. */
const K = 0.34;

export interface Load {
  kind: LoadKind; kg: number; unit: Unit; count: 1 | 2; bar?: BarSetup;
  /** A stack's weights in kg, lightest first. */
  stack?: number[];
  /** A wheel is spinning past weights: each is drawn as it is, without moving in or out. */
  fast?: boolean;
}

/** The metals and lights a piece is painted with, by id. */
const Paints = memo(function Paints({ use }: { use: string }) {
  const grad = (id: string, dir: [string, string, string, string], stops: [number, string, number?][]) => (
    use.includes(id) && <LinearGradient id={id} x1={dir[0]} y1={dir[1]} x2={dir[2]} y2={dir[3]}>
      {stops.map(([at, c, o]) => <Stop key={at} offset={at} stopColor={c} stopOpacity={o ?? 1} />)}
    </LinearGradient>
  );
  const down: [string, string, string, string] = ['0', '0', '0', '1'];
  return (
    <Defs>
      {grad('lit', ['0.15', '0', '0.8', '1'], [[0, '#fff', 0.5], [0.35, '#fff', 0.06], [0.62, '#000', 0.08], [1, '#000', 0.55]])}
      {grad('wall', down, [[0, '#000', 0.25], [0.1, '#fff', 0.42], [0.24, '#fff', 0.04], [0.55, '#000', 0.35], [1, '#000', 0.78]])}
      {grad('chr', down, [[0, '#5b626e'], [0.18, '#f4f7fb'], [0.38, '#a9b1bd'], [0.6, '#59606c'], [0.82, '#2a2e36'], [1, '#7d8592']])}
      {grad('stl', ['0.1', '0', '0.9', '1'], [[0, '#f6f8fb'], [0.45, '#a3abb7'], [0.55, '#d4dae2'], [1, '#5a616d']])}
      {grad('slab', down, [[0, '#6b7380'], [0.16, '#3d434e'], [1, '#22262e']])}
      {use.includes('shd') && <RadialGradient id="shd"><Stop offset={0} stopColor="#000" stopOpacity={0.75} /><Stop offset={1} stopColor="#000" stopOpacity={0} /></RadialGradient>}
    </Defs>
  );
});

/** A drawing covering part of the space, `k` points to the unit. */
function Box({ x, y, w, h, k, use, children }: { x: number; y: number; w: number; h: number; k: number; /** Its paints: "lit wall stl". */ use: string; children: ReactNode }) {
  return <Svg style={{ position: 'absolute', left: x * k, top: y * k }} width={w * k} height={h * k} viewBox={`${x} ${y} ${w} ${h}`}><Paints use={use} />{children}</Svg>;
}

const side = (a: number, t: number, r: number) => `M${a} ${-r}H${a + t}A${K * r} ${r} 0 0 1 ${a + t} ${r}H${a}A${K * r} ${r} 0 0 1 ${a} ${-r}Z`;
/** A cylinder on its side: its wall (with `rim` on it), then its face. */
function Disc({ a, t, r, c, rim, children }: { a: number; t: number; r: number; c: string; rim?: ReactNode; children?: ReactNode }) {
  return (
    <G>
      <Path d={side(a, t, r)} fill={c} />
      <Path d={side(a, t, r)} fill="url(#wall)" />
      {rim}
      <G transform={`translate(${a + t} 0) scale(${K} 1)`}>{children ?? <><Circle r={r} fill={c} /><Circle r={r} fill="url(#lit)" /></>}</G>
    </G>
  );
}
const Steel = ({ a, t, r }: { a: number; t: number; r: number }) => <Disc a={a} t={t} r={r} c="#8d95a1"><Circle r={r} fill="url(#stl)" /></Disc>;
/** A knurled grip. */
function Grip({ a, w, h }: { a: number; w: number; h: number }) {
  let d = '';
  for (let x = a + w * 0.12; x < a + w * 0.84; x += 4) d += `M${x} ${-h / 2}l3 ${h}M${x + 3} ${-h / 2}l-3 ${h}`;
  return <G><Rect x={a} y={-h / 2} width={w} height={h} fill="url(#chr)" /><Path d={d} stroke="#0c0f14" strokeOpacity={0.38} strokeWidth={0.9} fill="none" /></G>;
}
/** Dark ink on the light plates, white on the others. */
export const inkOn = (c: string) => { const n = parseInt(c.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 160 ? '#14171D' : '#fff'; };

/** Clear space between the weight on a plate's edge and the edge's borders. */
const EDGE_ROOM = 3.5;
/** The thin plates are drawn a little thicker than they are: their weight is on their edge. */
const plateSize = (p: Plate) => ({ r: 106 * p.height, t: 10 + 24 * p.thickness });
/** A plate with its weight on its edge, which the plates in front of it never cover. Its bolts turn in their own layer. */
function PlateDisc({ a, plate, r, t }: { a: number; plate: Plate; r: number; t: number }) {
  return (
    <Disc a={a} t={t} r={r} c={plate.color} rim={<EdgeText a={a} t={t} r={r} plate={plate} />}>
      <Circle r={r} fill={plate.color} /><Circle r={r} fill="url(#lit)" />
      <Circle r={r * 0.955} fill="none" stroke="#fff" strokeOpacity={0.4} strokeWidth={1.6} />
      <Circle r={r * 0.86} fill="none" stroke="#000" strokeOpacity={0.28} strokeWidth={r * 0.03} />
      <Circle r={r * 0.37} fill="#000" fillOpacity={0.35} /><Circle r={r * 0.34} fill="url(#stl)" />
      <Circle r={r * 0.15} fill="#1a1d23" />
    </Disc>
  );
}
const Bolts = ({ r }: { r: number }) => <G>{[0, 1, 2, 3, 4, 5].map((i) => <Circle key={i} cx={Math.cos(i * 1.047) * r * 0.25} cy={Math.sin(i * 1.047) * r * 0.25} r={r * 0.025} fill="#3b414b" />)}</G>;
/** The weight pressed into the edge that shows: read from the bottom up, in its middle, each figure following its curve. */
function EdgeText({ a, t, r, plate }: { a: number; t: number; r: number; plate: Plate }) {
  const chars = [...String(plate.weight)], wide = (c: string) => (c === '.' ? 0.3 : 0.64);
  const size = Math.min(26, (t - 2 * EDGE_ROOM) / 0.72);
  let y = (chars.reduce((n, c) => n + wide(c), 0) * size) / 2;
  const at = chars.map((c) => {
    const mid = y - (wide(c) * size) / 2;
    y -= wide(c) * size;
    const across = Math.sqrt(r * r - mid * mid);
    return { c, place: `translate(${a + t / 2 - K * across} ${mid}) rotate(${-90 - (Math.atan((K * mid) / across) * 180) / Math.PI})` };
  });
  return <G>{at.map(({ c, place }, i) => <Pressed key={i} place={place} text={c} size={size} on={plate.color} />)}</G>;
}
/** Figures pressed into a plate of colour `on`, centred on `place`. */
export function Pressed({ place, text, size, on }: { place: string; text: string; size: number; on: string }) {
  const ink = inkOn(on), white = ink === '#fff';
  const draw = (fill: string, opacity: number, off: number) => <SvgText y={size * 0.355 + off} textAnchor="middle" fontSize={size} fontWeight="800" fontFamily={fonts.rounded} fill={fill} fillOpacity={opacity}>{text}</SvgText>;
  return <G transform={place}>{draw(white ? '#000' : '#fff', 0.45, white ? -0.9 : 0.9)}{draw(ink, 1, 0)}</G>;
}

// ---- moving in and out ----
/** Slides along the sleeve from its open end, lands, and settles with a small rebound. */
const land = (dx: number, delay: number) => () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateX: dx }] },
    animations: {
      opacity: withDelay(delay, withTiming(1, { duration: 60 })),
      transform: [{ translateX: withDelay(delay, withSequence(withTiming(0, { duration: 250, easing: Easing.bezier(0.45, 0, 0.75, 1) }), withTiming(dx * 0.035, { duration: 60 }), withTiming(0, { duration: 90 }))) }],
    },
  };
};
const leave = (dx: number, ms: number) => () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ translateX: 0 }] },
    animations: { opacity: withTiming(0, { duration: ms }), transform: [{ translateX: withTiming(dx, { duration: ms, easing: OUT }) }] },
  };
};
const come = (dx: number, delay: number) => () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateX: dx }] },
    animations: { opacity: withDelay(delay, withTiming(1, { duration: 160 })), transform: [{ translateX: withDelay(delay, withTiming(0, { duration: 370, easing: OUT })) }] },
  };
};
const turnIn = (deg: number, delay: number) => () => {
  'worklet';
  return { initialValues: { transform: [{ rotate: `${deg}deg` }] }, animations: { transform: [{ rotate: withDelay(delay, withTiming('0deg', { duration: 300, easing: OUT })) }] } };
};

/** One plate on the bar: number i of n from the inside. */
const PlateOnBar = memo(function PlateOnBar({ plate, a, t, r, k, i, n, f, delay, still }: { plate: Plate; a: number; t: number; r: number; k: number; i: number; n: number; f: SharedValue<number>; delay: number; still: boolean }) {
  // How far this plate has come: it creeps in, then runs home and lands on its turn.
  const at = (v: number) => {
    'worklet';
    const q = Math.min(1, Math.max(0, v * n - i));
    return { q, e: q < 0.72 ? (q / 0.72) * 0.2 : 0.2 + 0.8 * Math.pow((q - 0.72) / 0.28, 3) };
  };
  const go = useAnimatedStyle(() => { const { q, e } = at(f.get()); return { opacity: Math.min(1, q * 6), transform: [{ translateX: (1 - e) * 230 * k }] }; });
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${(1 - at(f.get()).e) * 420}deg` }] }));
  return (
    <Animated.View style={StyleSheet.absoluteFill} entering={still ? undefined : land(165 * k, delay)} exiting={still ? undefined : leave(120 * k, 210)}>
      <Animated.View style={[StyleSheet.absoluteFill, go]}>
        <Box x={a - K * r - 2} y={AXIS - r - 2} w={t + 2 * K * r + 4} h={2 * r + 4} k={k} use="lit wall stl"><G transform={`translate(0 ${AXIS})`}><PlateDisc a={a} plate={plate} r={r} t={t} /></G></Box>
        {/* The bolts turn on their own layer, squashed as the face is. */}
        <View style={{ position: 'absolute', left: (a + t - r) * k, top: (AXIS - r) * k, width: 2 * r * k, height: 2 * r * k, transform: [{ scaleX: K }] }}>
          <Animated.View style={StyleSheet.absoluteFill} entering={still ? undefined : turnIn(200, delay)}>
            <Animated.View style={[StyleSheet.absoluteFill, spin]}><Svg width="100%" height="100%" viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`}><Bolts r={r} /></Svg></Animated.View>
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  );
});
/** The bar itself, the same whatever is on it. */
const Bar = memo(function Bar({ k }: { k: number }) {
  return (
    <Box x={-480} y={AXIS - 24} w={880} h={160} k={k} use="lit wall stl chr shd">
      <G transform={`translate(0 ${AXIS})`}>
        <Ellipse cx={200} cy={118} rx={150} ry={13} fill="url(#shd)" />
        <Grip a={-480} w={580} h={12} />
        <Steel a={92} t={9} r={21} />
        <Rect x={100} y={-12} width={235} height={24} fill="url(#chr)" />
        <Steel a={333} t={3} r={12} />
      </G>
    </Box>
  );
});
const Clip = memo(function Clip({ k }: { k: number }) {
  return <Box x={-12} y={AXIS - 40} w={40} h={68} k={k} use="lit wall stl"><G transform={`translate(0 ${AXIS})`}><Steel a={0} t={13} r={25} /><Rect x={3} y={-37} width={8} height={19} rx={4} fill={colors.cyan} /></G></Box>;
});

function BarArt({ load, k, f, still }: { load: Load; k: number; f: SharedValue<number>; still: boolean }) {
  const { unit } = load;
  const { perSide } = loadBarbell(toDisplay(load.kg, unit), unit, Math.round(toDisplay(load.bar!.kg, unit) * 10) / 10);
  // Many plates: each a little thinner, so the last still sits on the sleeve.
  const room = Math.min(1, 218 / Math.max(1, perSide.reduce((n, p) => n + plateSize(p).t + 1.5, 0)));
  let a = 102;
  // Which drawn plate each place on the bar shows. A plate changed by hand is a new one that slides on; in a fast
  // spin the ones there change into the next, which costs far less than new ones.
  const [drawn, setDrawn] = useState<{ is: string; made: number; at: { weight: number; key: number }[] }>({ is: '', made: 0, at: [] });
  let now = drawn;
  const is = perSide.map((p) => p.weight).join();
  if (drawn.is !== is) {
    let made = drawn.made;
    now = { is, at: perSide.map(({ weight }, i) => { const x = drawn.at[i]; return { weight, key: x && (x.weight === weight || load.fast) ? x.key : ++made }; }), made };
    setDrawn(now);
  }
  const on: { plate: (typeof perSide)[number]; r: number; t: number; a: number; key: number }[] = [];
  perSide.forEach((plate, i) => {
    const { r, t } = plateSize(plate);
    on.push({ plate, r, t: t * room, a, key: now.at[i]?.key ?? -i });
    a += t * room + 1.5;
  });
  // The plates that were already on: only the ones after them wait their turn.
  const [was, setWas] = useState({ n: on.length, kept: on.length });
  if (was.n !== on.length) setWas({ n: on.length, kept: Math.min(was.n, on.length) });
  const kept = Math.min(was.kept, on.length);
  const clip = useSharedValue((a + 1) * k);
  useEffect(() => { clip.set(still ? (a + 1) * k : withTiming((a + 1) * k, { duration: 340, easing: OUT })); }, [a, k, still, clip]);
  const clipStyle = useAnimatedStyle(() => ({ opacity: f.get() > 0.985 ? 1 : 0, transform: [{ translateX: clip.get() }] }));
  return (
    <View style={[StyleSheet.absoluteFill, { transformOrigin: [110 * k, AXIS * k, 0], transform: [{ rotate: '-3deg' }] }]}>
      <Bar k={k} />
      {on.map((p, i) => <PlateOnBar key={p.key} plate={p.plate} a={p.a} t={p.t} r={p.r} k={k} i={i} n={on.length} f={f} delay={Math.max(0, i - kept) * 75} still={still} />)}
      <Animated.View style={[StyleSheet.absoluteFill, clipStyle]}>
        <Clip k={k} />
      </Animated.View>
    </View>
  );
}

// ---- dumbbells, fixed barbells, kettlebells ----
function Head({ a, t, r, text }: { a: number; t: number; r: number; text?: string }) {
  return (
    <G>
      <Disc a={a} t={3} r={r * 0.9} c="#30343d" />
      <Disc a={a + 3} t={t - 6} r={r} c="#1d2027" />
      <Disc a={a + t - 3} t={3} r={r * 0.9} c="#30343d">
        <Circle r={r * 0.9} fill="#2a2e37" /><Circle r={r * 0.9} fill="url(#lit)" opacity={0.7} />
        <Circle r={r * 0.66} fill="url(#stl)" /><Circle r={r * 0.66} fill="none" stroke="#000" strokeOpacity={0.35} strokeWidth={2} />
        {text !== undefined && <SvgText textAnchor="middle" y={r * 0.21} fontSize={r * (text.length > 3 ? 0.42 : text.length > 2 ? 0.5 : 0.62)} fontWeight="700" fontFamily={fonts.rounded} fill="#14171D">{text}</SvgText>}
      </Disc>
    </G>
  );
}
// Drawn size follows the weight, up to a point.
const cap = (kg: number) => Math.min(60, kg);
const KETTLE = ['#F08BB4', '#2A62E8', '#F4C430', '#8E5BD6', '#23A559', '#F07B22', '#D93A34'];
function Bell({ kind, kg, text }: { kind: LoadKind; kg: number; text: string }) {
  const v = cap(kg);
  if (kind === 'barbell') {
    const r = 52 + v * 0.5, t = 34 + v * 0.35;
    return <G><Ellipse cx={0} cy={r + 22} rx={180} ry={12} fill="url(#shd)" /><Head a={-116 - t} t={t} r={r} /><Grip a={-112} w={232} h={17} /><Head a={116} t={t} r={r} text={text} /></G>;
  }
  if (kind === 'dumbbell') {
    const r = 40 + v * 0.78, t = 28 + v * 0.62;
    return <G><Ellipse cx={8} cy={r + 10} rx={t + 66} ry={12} fill="url(#shd)" /><Head a={-38 - t} t={t} r={r} /><Grip a={-34} w={78} h={22} /><Head a={38} t={t} r={r} text={text} /></G>;
  }
  // A kettlebell: an iron ball, a thick handle, the ring at its horns in the colour of its weight.
  const r = 46 + v * 0.62, c = KETTLE[Math.max(0, Math.min(6, Math.round((kg - 8) / 4)))];
  const y = -r * 1.02, w = r * 0.66;
  const handle = `M${-w} ${-r * 0.62}C${-w * 1.28} ${y - r * 0.62} ${-w * 0.86} ${y - r * 0.72} 0 ${y - r * 0.72}S${w * 1.28} ${y - r * 0.62} ${w} ${-r * 0.62}`;
  return (
    <G>
      <Ellipse cx={0} cy={r + 4} rx={r * 1.35} ry={11} fill="url(#shd)" />
      <Path d={handle} fill="none" stroke="#090b10" strokeWidth={r * 0.33} strokeLinecap="round" />
      <Path d={handle} fill="none" stroke="#2b303a" strokeWidth={r * 0.27} />
      <Path d={`M${-w * 1.03} ${-r * 0.8}C${-w * 1.2} ${y - r * 0.6} ${-w * 0.8} ${y - r * 0.77} 0 ${y - r * 0.77}`} fill="none" stroke="#aab4c4" strokeOpacity={0.6} strokeWidth={r * 0.05} strokeLinecap="round" />
      <Path d={`M${-w * 1.16} ${-r * 0.72}l${w * 0.36} ${-r * 0.13}M${w * 1.16} ${-r * 0.72}l${-w * 0.36} ${-r * 0.13}`} stroke={c} strokeWidth={r * 0.13} strokeLinecap="round" />
      <Circle r={r} fill="#1b1f28" /><Circle r={r} fill="url(#lit)" /><Circle r={r - 1} fill="none" stroke="#fff" strokeOpacity={0.14} strokeWidth={2} />
      <Circle r={r * 0.56} fill="#11141b" /><Circle r={r * 0.56} fill="none" stroke={c} strokeWidth={r * 0.075} />
      <SvgText y={r * 0.17} textAnchor="middle" fontSize={r * (text.length > 3 ? 0.36 : 0.5)} fontWeight="700" fontFamily={fonts.rounded} fill="#fff">{text}</SvgText>
    </G>
  );
}

function BellArt({ load, k, f, still, resting }: { load: Load; k: number; f: SharedValue<number>; still: boolean; resting: boolean }) {
  const { kind, kg, count } = load;
  const text = formatWeight(kg, load.unit);
  // Heavier comes up from below, lighter down from above.
  const [was, setWas] = useState({ kg, up: true, key: text });
  const up = was.kg === kg ? was.up : kg > was.kg;
  // Spinning past weights the same bell changes; stopped on one, or a step at a time, it is put down for the next.
  if (was.kg !== kg) setWas({ kg, up, key: load.fast ? was.key : text });
  const v = cap(kg);
  const places: [number, number, number][] = kind === 'barbell' ? [[180, AXIS, Math.min(0.92, 330 / (232 + 2 * (34 + v * 0.35) + 2 * K * (52 + v * 0.5) + 20))]] : count === 1 ? [[188, AXIS + (kind === 'kettlebell' ? 24 : 0), 1.12]] : [[128, 84 + (kind === 'kettlebell' ? 22 : 0), 0.84], [214, 148, 1]];
  // Resting: it fills from the floor up, over its own shadow.
  const fill = useAnimatedStyle(() => ({ height: Math.max(0, f.get() * 0.96 + 0.04) * H * k }));
  const drawn = places.map(([x, y, z], i) => (
    <Animated.View key={`${was.key}-${i}`} style={StyleSheet.absoluteFill} entering={still ? undefined : come((up ? 130 : -130) * k, i * 45)} exiting={still ? undefined : leave((up ? -70 : 70) * k, 170)}>
      <Box x={-40} y={-20} w={W + 80} h={H + 40} k={k} use="lit wall stl chr shd"><G transform={`translate(${x} ${y}) scale(${z})`}><Bell kind={kind} kg={kg} text={text} /></G></Box>
    </Animated.View>
  ));
  return (
    <>
      {resting && <View style={[StyleSheet.absoluteFill, { opacity: 0.16 }]}><Box x={-40} y={-20} w={W + 80} h={H + 40} k={k} use="lit wall stl chr shd">{places.map(([x, y, z], i) => <G key={i} transform={`translate(${x} ${y}) scale(${z})`}><Bell kind={kind} kg={kg} text="" /></G>)}</Box></View>}
      <Animated.View style={[{ position: 'absolute', left: -40 * k, right: -40 * k, bottom: 0, overflow: 'hidden' }, fill]}>
        <View style={{ position: 'absolute', left: 40 * k, bottom: 0, width: W * k, height: H * k }}>{drawn}</View>
      </Animated.View>
    </>
  );
}

// ---- a machine's stack ----
const SLABS = 16;
const NONE: number[] = [];
function StackArt({ load, k, f, tint, still }: { load: Load; k: number; f: SharedValue<number>; tint: string; still: boolean }) {
  const all = load.stack ?? NONE, { unit } = load;
  let at = 0;
  all.forEach((x, i) => { if (x <= load.kg + 0.001) at = i; });
  const from = Math.max(0, Math.min(all.length - SLABS, at - 10));
  const shown = useMemo(() => all.slice(from, from + SLABS), [all, from]);
  const n = Math.max(1, shown.length), h = 212 / n - 1.5, idx = at - from + 1;
  const pin = useSharedValue(idx);
  useEffect(() => { pin.set(still ? idx : withTiming(idx, { duration: 260, easing: OUT })); }, [idx, still, pin]);
  // The slabs over the pin light up; resting, one by one.
  const lit = useAnimatedStyle(() => { const v = f.get(); return { height: (v >= 1 ? pin.get() : Math.floor(v * idx + 0.001)) * (h + 1.5) * k }; });
  const pinStyle = useAnimatedStyle(() => ({ opacity: f.get() > 0.96 ? 1 : 0.25, transform: [{ translateY: (30 + (pin.get() - 1) * (h + 1.5) + h / 2) * k }] }));
  const slabs = useMemo(() => (
    <Box x={90} y={0} w={196} h={H} k={k} use="slab chr stl">
      <Rect x={146} y={6} width={8} height={242} rx={3} fill="url(#chr)" /><Rect x={221} y={6} width={8} height={242} rx={3} fill="url(#chr)" />
      <Rect x={185.5} y={2} width={4} height={16} fill="#0c0e12" stroke="#59606c" /><Rect x={172} y={14} width={31} height={14} rx={4} fill="url(#stl)" />
      {shown.map((x, i) => { const y = 30 + i * (h + 1.5); return (
        <G key={x}>
          <Rect x={92} y={y} width={191} height={h} rx={3} fill="url(#slab)" />
          <SvgText x={103} y={y + h / 2 + Math.min(13, h * 0.85) * 0.34} fontSize={Math.min(13, h * 0.85)} fontWeight="600" fontFamily={fonts.rounded} fill="#c9d0da">{formatWeight(x, unit)}</SvgText>
          <Circle cx={187.5} cy={y + h / 2} r={2.8} fill="#0b0d11" />
        </G>
      ); })}
    </Box>
  ), [shown, h, k, unit]);
  return (
    <>
      {slabs}
      <Animated.View style={[{ position: 'absolute', left: 92 * k, top: 30 * k, width: 191 * k, overflow: 'hidden' }, lit]}>
        {shown.map((x, i) => <View key={x} style={{ position: 'absolute', left: 0, right: 0, top: i * (h + 1.5) * k, height: h * k, borderRadius: 3 * k, backgroundColor: tint, opacity: 0.36 }} />)}
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W * k, height: 0 }, pinStyle]}>
        <Box x={180} y={-10} w={124} h={20} k={k} use="chr"><Rect x={187} y={-3} width={76} height={6} rx={3} fill="url(#chr)" /><Rect x={250} y={-8} width={42} height={16} rx={8} fill={colors.cyan} /></Box>
      </Animated.View>
    </>
  );
}

/** The load in a box of `w` × `h` points, as large as fits. `f` is how much of it is put together, 0 to 1. */
export const LoadArt = memo(function LoadArt({ load, w, h, f, tint, resting }: { load: Load; w: number; h: number; f: SharedValue<number>; tint: string; resting: boolean }) {
  const calm = useReducedMotion(), still = calm || !!load.fast;
  const k = Math.min(w / W, h / H);
  const plates = load.kind === 'barbell' && !!load.bar && !load.bar.fixed;
  // Heard once, as the new load comes to rest; a wheel still turning keeps putting it off.
  const heard = useRef(load.kg);
  useEffect(() => {
    if (heard.current === load.kg) return;
    const t = setTimeout(() => { heard.current = load.kg; touch('clank'); }, 270);
    return () => clearTimeout(t);
  }, [load.kg]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: (w - W * k) / 2, top: (h - H * k) / 2, width: W * k, height: H * k }}>
      {plates ? <BarArt load={load} k={k} f={f} still={still} /> : load.kind === 'stack' ? <StackArt load={load} k={k} f={f} tint={tint} still={still} /> : <BellArt load={load} k={k} f={f} still={still} resting={resting} />}
    </View>
  );
}, (a, b) => a.w === b.w && a.h === b.h && a.f === b.f && a.tint === b.tint && a.resting === b.resting
  && (['kind', 'kg', 'unit', 'count', 'bar', 'stack', 'fast'] as const).every((x) => a.load[x] === b.load[x]));
