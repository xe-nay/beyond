// The one surface of the app, in three levels. What is read is a plain flat rectangle. What is pressed is a plain
// rectangle that stands up: lighter, with light on its top edge. What is in focus (lit in the accent or in chrome: the
// main button, what is chosen, what is on now) has corners really cut off and light in the cuts. Side by side, the
// first and the last are cut on their outer corners, one the mirror of the other, and what is between them is plain.
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type ColorValue, type LayoutChangeEvent, type StyleProp, type TextInputProps, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { colors, radius } from '../theme';

type Paint = ColorValue;
/** `steel` is read, `quiet` is pressed; the others are in focus. */
export type Tone = 'steel' | 'live' | 'chrome' | 'red' | 'quiet';
/** Where a cut box stands: `left` and `right` are cut on their outer corners, `middle` on none, `all` holds a whole row, `top` and `bottom` are the two floors of one; without one it is alone, cut top left and bottom right. */
export type Side = 'left' | 'middle' | 'right' | 'all' | 'top' | 'bottom';
/** The side of the `i`th of `n` that stand side by side. */
export const sideOf = (i: number, n: number): Side | undefined => (n < 2 ? undefined : i === 0 ? 'left' : i === n - 1 ? 'right' : 'middle');
/** The corners cut: top left, top right, bottom right, bottom left. */
const corners = (side?: Side) => (side === 'left' ? [1, 0, 0, 1] : side === 'right' ? [0, 1, 1, 0] : side === 'middle' ? [0, 0, 0, 0] : side === 'all' ? [1, 1, 1, 1] : side === 'top' ? [1, 1, 0, 0] : side === 'bottom' ? [0, 0, 1, 1] : [1, 0, 1, 0]);
/** The outline, its corners cut by `c`, `i` in from the edge. */
export function cut(w: number, h: number, c: number, i = 0, side?: Side) {
  const k = c + i * 0.42, [tl, tr, br, bl] = corners(side), x = w - i, y = h - i;
  return `M${tl ? k : i} ${i}${tr ? `H${w - k}L${x} ${k}` : `H${x}`}${br ? `V${h - k}L${w - k} ${y}` : `V${y}`}${bl ? `H${k}L${i} ${h - k}` : `H${i}`}${tl ? `V${k}` : ''}Z`;
}
/** Never more than a third of the short side, so a small box keeps its shape. */
const cornerOf = (r: number, w: number, h: number) => Math.min(r, Math.min(w, h) * 0.32);
/** The colour a box lies on. */
const Ground = createContext<string>(colors.black);
/** The size of the view it is given to, read before the first frame where the platform can. */
function useSize() {
  const ref = useRef<View>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const take = (w: number, h: number) => setSize((s) => (Math.abs(s.w - w) < 0.01 && Math.abs(s.h - h) < 0.01 ? s : { w, h }));
  useLayoutEffect(() => {
    const at = ref.current as unknown as { offsetWidth?: number; offsetHeight?: number } | null;
    if (at?.offsetWidth && at.offsetHeight) take(at.offsetWidth, at.offsetHeight);
  }, []);
  return [{ ref, onLayout: (e: LayoutChangeEvent) => take(e.nativeEvent.layout.width, e.nativeEvent.layout.height) }, size] as const;
}
/** The holder of a drawing as big as the view it is in. */
function Drawn({ children }: { children: (w: number, h: number) => ReactNode }) {
  const [at, { w, h }] = useSize();
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} {...at}>{w > 0 && h > 0 && <Svg width={w} height={h}>{children(w, h)}</Svg>}</View>;
}
/** The cuts alone, struck brighter than the line. */
function Strike({ w, h, c, color, side }: { w: number; h: number; c: number; color: string; side?: Side }) {
  const [tl, tr, br, bl] = corners(side);
  return <Path d={`${tl ? `M${c} .6L.6 ${c}` : ''}${tr ? `M${w - c} .6L${w - 0.6} ${c}` : ''}${br ? `M${w - 0.6} ${h - c}L${w - c} ${h - 0.6}` : ''}${bl ? `M.6 ${h - c}L${c} ${h - 0.6}` : ''}` || 'M0 0'} stroke={color} strokeWidth={1.4} />;
}
const EDGE = [[0, '#E9EFF5'], [0.14, '#5B6672'], [0.38, '#262C33'], [0.62, '#1B2026'], [0.88, '#6E7986'], [1, '#F3F7FA']] as const;
const LIVE = [[0, colors.hot], [0.18, colors.accent], [0.46, '#3A0D09'], [0.7, '#1B2026'], [1, '#A9B4C0']] as const;
const STEEL = [[0, '#181C22'], [0.46, '#0C0E12'], [1, '#090A0D']] as const;
const RAISED = [[0, '#22272E'], [1, '#14181D']] as const;
const CHROME = [[0, '#FFFFFF'], [0.38, '#E6ECF1'], [0.72, '#BCC6D0'], [1, '#8996A3']] as const;
const RED = [[0, '#FF8468'], [0.3, '#FF4632'], [0.62, '#EC2A18'], [1, '#A3170C']] as const;
const stops = (s: readonly (readonly [number, string])[]) => s.map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />);

/**
 * Light from the top edge to the bottom one, leaning `x` of the width on its way (from the right when under 0). In points of
 * the box: given as shares of it, iOS draws the light along the slant instead, and a wide button is bright left and dark right.
 */
function slope(w: number, h: number, x: number) {
  const d = 1 + x * x, ax = x / (d * w), ay = 1 / (d * h), n = ax * ax + ay * ay, from = x < 0 ? w : 0;
  return { gradientUnits: 'userSpaceOnUse' as const, x1: from, y1: 0, x2: from + ax / n, y2: ay / n };
}

/** A plain rectangle: flat to be read, or raised (lighter, lit along its top edge) to be pressed. */
const Plain = ({ raised }: { raised?: boolean }) => (
  <View pointerEvents="none" style={[StyleSheet.absoluteFill, raised ? styles.raised : styles.flat]}>{raised && <View style={styles.rim} />}</View>
);

export function Panel({ tone = 'steel', corner = 14, tint, side }: { tone?: Tone; corner?: number; /** The light in the corners, where it says something. */ tint?: string; side?: Side }) {
  return tone === 'steel' && !side ? <Plain /> : tone === 'quiet' && !side ? <Plain raised /> : <Lit tone={tone} corner={corner} tint={tint} side={side} />;
}

function Lit({ tone, corner, tint, side }: { tone: Tone; corner: number; tint?: string; side?: Side }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [at, { w, h }] = useSize();
  const c = cornerOf(corner, w, h), solid = tone === 'chrome' || tone === 'red', light = tint ?? colors.accent, on = tone === 'live', quiet = tone === 'quiet' || tone === 'steel';
  // The light comes out of the cuts: of both on the left for the first of a row, on the right for the last.
  const from = side === 'right' ? w : 0, to = side === 'left' ? 0 : w;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} {...at}>
      {w > 0 && h > 0 && (
        <Svg width={w} height={h}>
          <Defs>
            <LinearGradient id={`${id}e`} {...slope(w, h, side === 'right' ? -1 : 1)}>{stops(on ? LIVE : EDGE)}</LinearGradient>
            <LinearGradient id={`${id}f`} {...slope(w, h, solid ? 0.06 : 0.4)}>{stops(tone === 'chrome' ? CHROME : tone === 'red' ? RED : quiet ? RAISED : STEEL)}</LinearGradient>
            {on && <RadialGradient id={`${id}a`} gradientUnits="userSpaceOnUse" cx={from} cy="0" r={230}><Stop offset="0" stopColor={light} stopOpacity={0.42} /><Stop offset="1" stopColor={light} stopOpacity="0" /></RadialGradient>}
            {on && <RadialGradient id={`${id}b`} gradientUnits="userSpaceOnUse" cx={to} cy={h} r={220}><Stop offset="0" stopColor={light} stopOpacity={0.24} /><Stop offset="1" stopColor={light} stopOpacity="0" /></RadialGradient>}
          </Defs>
          {solid ? <Path d={cut(w, h, c, 0, side)} fill={`url(#${id}f)`} /> : (
            <>
              <Path d={cut(w, h, c, 0, side)} fill={`url(#${id}e)`} opacity={quiet ? 0.6 : 1} />
              <Path d={cut(w, h, c, 1, side)} fill={`url(#${id}f)`} />
              {on && <><Path d={cut(w, h, c, 1, side)} fill={`url(#${id}a)`} /><Path d={cut(w, h, c, 1, side)} fill={`url(#${id}b)`} /></>}
            </>
          )}
        </Svg>
      )}
    </View>
  );
}

/**
 * The outline of every box of the app: two corners really cut off, the line following the cut. Put it first inside a view
 * without a colour or a border of its own. `fill` in several colours runs from corner to corner; `lit` strikes the two cuts brighter.
 */
export function Shape({ fill, line, width = 1, dashed, corner = radius.md, lit, glow, side }: { side?: Side; fill?: Paint | readonly string[]; line?: Paint; width?: number; dashed?: boolean; corner?: number; lit?: string; glow?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, ''), many = Array.isArray(fill) ? (fill as readonly string[]) : null, stroke = line ? width : 0;
  return (
    <Drawn>{(w, h) => {
      const c = cornerOf(corner, w, h), d = cut(w, h, c, stroke / 2, side);
      return (
        <>
          {(many || glow) && <Defs>
            {many && <LinearGradient id={`${id}f`} {...slope(w, h, 0.75)}>{many.map((x, k) => <Stop key={k} offset={k / (many.length - 1)} stopColor={x} />)}</LinearGradient>}
            {glow && <RadialGradient id={`${id}g`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={Math.max(150, w * 0.6)}><Stop offset="0" stopColor={glow} stopOpacity={0.3} /><Stop offset="1" stopColor={glow} stopOpacity="0" /></RadialGradient>}
          </Defs>}
          <Path d={d} fill={many ? `url(#${id}f)` : (fill as string) ?? 'none'} />
          {glow && <Path d={d} fill={`url(#${id}g)`} />}
          {stroke > 0 && <Path d={d} fill="none" stroke={line as string} strokeWidth={stroke} strokeDasharray={dashed ? [5, 4] : undefined} />}
          {lit && side !== 'middle' && <Strike w={w} h={h} c={c} color={lit} side={side} />}
        </>
      );
    }}</Drawn>
  );
}

/** The same outline over a view that clips what it holds (a picture, a wheel): the cut corners take the colour it lies on. */
export function Frame({ corner = radius.md, line, width = 1, lit, side }: { side?: Side; corner?: number; line?: Paint; width?: number; lit?: string }) {
  const ground = useContext(Ground);
  return (
    <Drawn>{(w, h) => {
      const c = cornerOf(corner, w, h), [tl, tr, br, bl] = corners(side);
      return (
        <>
          <Path d={`M0 0${tl ? `M0 0H${c}L0 ${c}Z` : ''}${tr ? `M${w} 0V${c}L${w - c} 0Z` : ''}${br ? `M${w} ${h}H${w - c}L${w} ${h - c}Z` : ''}${bl ? `M0 ${h}V${h - c}L${c} ${h}Z` : ''}`} fill={ground} />
          {line && <Path d={cut(w, h, c, width / 2, side)} fill="none" stroke={line as string} strokeWidth={width} />}
          {lit && side !== 'middle' && <Strike w={w} h={h} c={c} color={lit} side={side} />}
        </>
      );
    }}</Drawn>
  );
}

/** Whether a colour is one of the two that light something: the red (and what it cools to), or bright chrome. `least`: how solid it must be. */
function lights(x: unknown, least: number) {
  if (typeof x !== 'string') return false;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(x), rgb = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(x);
  const [r, g, b] = hex ? hex.slice(1).map((v) => parseInt(v, 16)) : rgb ? rgb.slice(1, 4).map(Number) : [0, 0, 0];
  return (rgb?.[4] === undefined ? 1 : Number(rgb[4])) >= least && ((r > 150 && r - b > 60) || Math.min(r, g, b) > 200);
}

/**
 * Takes the colour, border and corner out of a style and draws them at its level: cut where it is lit or given a `side`
 * (`borderRadius` is how much is cut off), else a plain rectangle, raised when it is `pressed`. Nothing in the app is
 * round; a style without a `borderRadius` is left alone.
 */
export function cutOf(flat: ViewStyle, { side, pressed }: { side?: Side; pressed?: boolean } = {}): { style: ViewStyle; back: ReactNode; front: ReactNode; ground?: string } {
  if (!flat.borderRadius || typeof flat.borderRadius !== 'number' || flat.borderRadius <= 2) return { style: flat, back: null, front: null };
  const { borderRadius, ...square } = flat, { backgroundColor, borderWidth, borderColor, borderStyle, ...style } = square;
  const line = borderWidth && borderColor && borderColor !== 'transparent' ? borderColor as Paint : undefined, width = Math.max(0.75, (borderWidth as number) || 0);
  const clips = flat.overflow === 'hidden', fill = backgroundColor === 'transparent' ? undefined : backgroundColor as Paint;
  // What lies on it needs its colour for its own corners; a see-through one passes on the colour under it.
  const ground = typeof fill === 'string' && /^#[0-9a-f]{6}$/i.test(fill) ? fill : undefined;
  if (side === 'middle' || (!side && !lights(fill, 0.5) && !(line && lights(line, 0.4)))) return { style: square, back: pressed && fill ? <View pointerEvents="none" style={styles.rim} /> : null, front: null, ground };
  return {
    style: clips ? { ...style, backgroundColor } : style,
    back: clips ? null : <Shape fill={fill} line={line} width={width} dashed={borderStyle === 'dashed'} corner={borderRadius} side={side} />,
    front: clips ? <Frame corner={borderRadius} line={line} width={width} side={side} /> : null,
    ground,
  };
}

export const On = ({ ground, children }: { ground?: string; children: ReactNode }) => (ground ? <Ground.Provider value={ground}>{children}</Ground.Provider> : <>{children}</>);

/** A view whose colour, border and corner are drawn at its level. */
export function Box({ style, side, children, ...rest }: ViewProps & { ref?: Ref<View>; side?: Side }) {
  const x = cutOf(StyleSheet.flatten(style) ?? {}, { side });
  return <View {...rest} style={x.style}>{x.back}<On ground={x.ground}>{children}</On>{x.front}</View>;
}

/** The same for a view that moves: `style` is what it looks like, `moving` what the animation drives. */
export function MovingBox({ style, moving, side, children, ...rest }: Omit<ComponentProps<typeof Animated.View>, 'style'> & { side?: Side; style?: StyleProp<ViewStyle>; moving?: AnimatedStyle<ViewStyle>; children?: ReactNode }) {
  const x = cutOf(StyleSheet.flatten(style) ?? {}, { side });
  return <Animated.View {...rest} style={[x.style, moving]}>{x.back}<On ground={x.ground}>{children}</On>{x.front}</Animated.View>;
}

/** What is behind a sheet from the bottom: only its top left corner is cut, the rest runs off the screen. */
export function SheetBack({ fill, line }: { fill: string; line: string }) {
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: -40, bottom: -40 }}><Shape fill={fill} line={line} corner={22} lit={line} /></View>;
}

/** Around every screen: its colour for the corners of what lies on it, and on a sheet from the bottom the cut of its top left corner. */
export function SheetGround({ ground, sheet, children }: { ground?: string; sheet?: boolean; children: ReactNode }) {
  return (
    <On ground={ground}>
      {children}
      {sheet && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0 }}><Svg width={26} height={26}><Path d="M0 0H25L0 25Z" fill={colors.black} /><Path d="M25 .5L.5 25" stroke={colors.accent} strokeWidth={1.4} /></Svg></View>}
    </On>
  );
}

const PLACE = ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'width', 'height', 'minHeight', 'minWidth', 'maxWidth', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical'];
/** A text field in its box. */
export function Field({ style, ref, ...rest }: TextInputProps & { ref?: Ref<TextInput> }) {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>, outer: Record<string, unknown> = { justifyContent: 'center' }, text: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) (PLACE.includes(k) || /^(border|backgroundColor|opacity)/.test(k) ? outer : text)[k] = v;
  return <Box style={outer as ViewStyle}><TextInput {...rest} ref={ref} style={[text as TextStyle, 'height' in flat || 'minHeight' in flat ? { flexGrow: 1 } : null]} /></Box>;
}

const styles = StyleSheet.create({
  flat: { backgroundColor: '#0D0F13', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  raised: { backgroundColor: colors.surface2 },
  rim: { position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: 'rgba(233, 239, 245, 0.22)' },
});
