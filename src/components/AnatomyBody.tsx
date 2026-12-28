// Yond drawn flat, front and back (src/data/muscle-map): a dark grey body with its muscles set inside it, never touching, each
// with one soft light. The parts an exercise works turn red, hottest where it leads (domain/anatomy.ts). The whole body keeps to
// the plain muscles; `fine` cuts the chest and the back into their own parts, for the close view inside an exercise. Each level is
// its own layer, so the layers can light up in order (what leads first) and the part picked can pulse, with opacity alone.
import { memo, useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import female from '../data/muscle-map/female.json';
import male from '../data/muscle-map/male.json';
import type { Level } from '../domain/backFocus';
import type { Part } from '../domain/anatomy';
import { colors } from '../theme';

type Sex = 'male' | 'female';
type View2 = 'front' | 'rear';
type Box = [number, number, number, number]; // x, y, width, height
/** One plate: the view it is in, its part (`m`; `u` where it is several parts drawn as one, `c` where it is one of those) or what
 *  else it is, its outline, its bounds, and on his left side the point where it is fullest. */
interface Plate { v: 'f' | 'r'; m?: Part; u?: Part[]; c?: 1; k?: 'body' | 'skin' | 'head' | 'hair' | 'hairLight' | 'hairMid' | 'hairDark' | 'eye'; d: string; b: number[]; at?: [number, number] }
const MAPS = { male, female } as unknown as Record<Sex, { w: number; h: number; shapes: Plate[] }>;

/** Shades by level: helps, works hard, leads. */
export const SHADES: Record<Level, string> = { 1: '#8A2F26', 2: '#C5301F', 3: colors.accent };
/** The light on a plate, from above and inside to below and outside. */
const LIT = {
  muscle: ['#364156', '#273041', '#1E2532'], tissue: ['#1D2533', '#161C28', '#10151E'], 
  hair: ['#4E5B72', '#38445A', '#262F40'], hairLight: ['#7B889D', '#526079', '#333F54'], hairMid: ['#3E495D', '#2D3748', '#202836'], hairDark: ['#202837', '#19202C', '#131924'],
  white: ['#FFFFFF', '#F1F4F7', '#CBD4DD'],
  l3: ['#FF6049', '#FA3A29', '#D6251A'], l2: ['#C93A2B', '#A92A1E', '#841C13'], l1: ['#7F3029', '#66241E', '#4E1A16'],
} as const;
type Tint = keyof typeof LIT;

export const viewOf = (sex: Sex, view: View2 | 'both'): Box => { const { w, h } = MAPS[sex]; return [view === 'rear' ? w : 0, 0, view === 'both' ? w * 2 : w, h]; };
const partsOf = (p: Plate): Part[] => p.u ?? (p.m ? [p.m] : []);

/** The view (front or back) where the work is, cut down to the lit parts, for a small picture. */
export function focusBox(parts: [Part, Level][], sex: Sex = 'male', aspect = 0.75, only?: View2): { view: View2; box: Box } {
  const { w: vw, h: vh, shapes } = MAPS[sex], level = new Map(parts);
  const lit = shapes.filter((p) => p.m && level.has(p.m));
  const score = (v: 'f' | 'r') => lit.filter((p) => p.v === v).reduce((n, p) => n + (level.get(p.m!) ?? 0) ** 2 * Math.sqrt((p.b[2] - p.b[0]) * (p.b[3] - p.b[1])), 0);
  const view = only ?? (score('r') > score('f') ? 'rear' : 'front');
  const mine = lit.filter((p) => p.v === (view === 'rear' ? 'r' : 'f'));
  if (!mine.length) return { view, box: viewOf(sex, view) };
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of mine) { const [a, b, c, d] = p.b; x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); }
  // Pad, keep both sides of the body (the parts come in pairs), then widen to the picture's shape.
  const pad = 60;
  let h = Math.max(y1 - y0 + pad * 2, 360), w = Math.max(x1 - x0 + pad * 2, 300);
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  const cx = (view === 'rear' ? vw : 0) + vw / 2, cy = h >= vh ? vh / 2 : Math.min(Math.max((y0 + y1) / 2, h / 2), vh - h / 2);
  return { view, box: [cx - w / 2, cy - h / 2, w, h] };
}

/** The lit parts seen from one side, each with the point on the body its name points at (his left, the right of the picture). */
export function partSpots(parts: [Part, Level][], sex: Sex, view: View2): { part: Part; level: Level; at: [number, number] }[] {
  const v = view === 'rear' ? 'r' : 'f', size = (p: Plate) => (p.b[2] - p.b[0]) * (p.b[3] - p.b[1]);
  return parts.flatMap(([part, level]) => {
    const spot = MAPS[sex].shapes.filter((p) => p.v === v && p.m === part && p.at).sort((a, b) => size(b) - size(a))[0];
    return spot ? [{ part, level, at: spot.at! }] : [];
  });
}

const Layer = memo(function Layer({ items, tint, sex, box, width, height, onPress }: { items: Plate[]; tint: Tint | ((p: Plate) => Tint); sex: Sex; box: Box; width: number; height: number; onPress?: (p: Part) => void }) {
  const w = MAPS[sex].w, of = items.map((p) => (typeof tint === 'string' ? tint : tint(p)));
  const used = [...new Set(of)];
  // Both sides are lit from the middle of the body outwards.
  const side = (p: Plate) => ((p.b[0] + p.b[2]) / 2 < (p.v === 'f' ? w / 2 : w * 1.5) - 0.5 ? 'L' : 'R');
  return (
    <Svg width={width} height={height} viewBox={box.join(' ')} style={ABS} pointerEvents={onPress ? 'box-none' : 'none'}>
      <Defs>
        {used.flatMap((t) => (['L', 'R'] as const).map((s) => (
          <LinearGradient key={t + s} id={`plate-${t}${s}`} x1={s === 'L' ? 0.8 : 0.2} y1={0} x2={s === 'L' ? 0.2 : 0.8} y2={1}>
            {LIT[t].map((c, i) => <Stop key={i} offset={[0, 0.45, 1][i]} stopColor={c} />)}
          </LinearGradient>
        )))}
      </Defs>
      {items.map((p, i) => (
        <Path key={i} d={p.d} fill={p.k === 'eye' ? colors.accent : `url(#plate-${of[i]}${side(p)})`} onPress={onPress && partsOf(p).length ? () => onPress(partsOf(p)[0]) : undefined} />
      ))}
    </Svg>
  );
});
const plain = (p: Plate): Tint => (p.k === 'body' || p.k === 'head' ? 'tissue' : !p.k || p.k === 'skin' || p.k === 'eye' ? 'muscle' : p.k);

/** The whole body, each part at the level `level` gives it (grey where it gives none), a `picked` one white; a part can be tapped. */
export function PlateBody({ level, picked, sex = 'male', view, height, onPress }: { level: (p: Part) => Level | undefined; picked?: (p: Part) => boolean; sex?: Sex; view: View2; height: number; onPress?: (p: Part) => void }) {
  const box = viewOf(sex, view), width = height * (box[2] / box[3]);
  const shown = useMemo(() => MAPS[sex].shapes.filter((p) => !p.c && p.v === (view === 'rear' ? 'r' : 'f')), [sex, view]);
  const tint = (p: Plate): Tint => { if (picked && partsOf(p).some(picked)) return 'white'; const l = Math.max(0, ...partsOf(p).map((x) => level(x) ?? 0)) as Level | 0; return l ? `l${l}` : plain(p); };
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <Layer items={shown} tint={tint} sex={sex} box={box} width={width} height={height} onPress={onPress} />
    </View>
  );
}

/**
 * The body with the parts lit by level. `view` picks front, back or both side by side; `box` crops; `fine` shows the parts of the
 * chest and the back apart. `reveal` changing lights the layers again in order; `selected` pulses one part in white.
 */
export function AnatomyBody({ parts, sex = 'male', view = 'both', box, width, height, reveal, selected, fine }: {
  parts: [Part, Level][]; sex?: Sex; view?: View2 | 'both'; box?: Box; width: number; height?: number; reveal?: string | number; selected?: Part | null; fine?: boolean;
}) {
  const reduced = useReducedMotion();
  const { w: half, shapes } = MAPS[sex], vb = box ?? viewOf(sex, view), h = height ?? width * (vb[3] / vb[2]);
  const mid = vb[0] + vb[2] / 2, wide = vb[2] > half * 1.5;
  const shown = useMemo(() => shapes.filter((p) => (fine ? !p.u : !p.c) && (wide || p.v === (mid < half ? 'f' : 'r'))), [shapes, wide, mid, half, fine]);
  const byLevel = useMemo(() => {
    const level = new Map(parts);
    const of = (p: Plate) => Math.max(0, ...partsOf(p).map((x) => level.get(x) ?? 0));
    return ([1, 2, 3] as Level[]).map((l) => shown.filter((p) => of(p) === l));
  }, [parts, shown]);

  // Leads first, then works hard, then helps.
  const o3 = useSharedValue(1), o2 = useSharedValue(1), o1 = useSharedValue(1);
  useEffect(() => {
    if (reduced || reveal === undefined) return;
    [o3, o2, o1].forEach((o, i) => { o.set(0); o.set(withDelay(80 + i * 140, withTiming(1, { duration: 320 }))); });
  }, [reveal, reduced, o1, o2, o3]);
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!selected || reduced) { pulse.set(1); return; }
    pulse.set(withRepeat(withSequence(withTiming(0.35, { duration: 700 }), withTiming(1, { duration: 700 })), -1));
  }, [selected, reduced, pulse]);
  const s3 = useAnimatedStyle(() => ({ opacity: o3.get() }));
  const s2 = useAnimatedStyle(() => ({ opacity: o2.get() }));
  const s1 = useAnimatedStyle(() => ({ opacity: o1.get() }));
  const sp = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  const full = [ABS, { width, height: h }], size = { box: vb, width, height: h, sex };

  return (
    <View style={{ width, height: h, overflow: 'hidden' }} pointerEvents="none">
      <Layer items={shown} tint={plain} {...size} />
      <Animated.View style={[full, s1]}><Layer items={byLevel[0]} tint="l1" {...size} /></Animated.View>
      <Animated.View style={[full, s2]}><Layer items={byLevel[1]} tint="l2" {...size} /></Animated.View>
      <Animated.View style={[full, s3]}><Layer items={byLevel[2]} tint="l3" {...size} /></Animated.View>
      {selected && <Animated.View style={[full, sp]}><Layer items={shown.filter((p) => partsOf(p).includes(selected))} tint="white" {...size} /></Animated.View>}
    </View>
  );
}

const ABS = { position: 'absolute' as const, left: 0, top: 0 };
