// The one surface of the app: black steel with two corners cut off, a thin chrome edge, red light coming out of
// the cut corners and one hard reflection across it. Put it first inside a view that has no colour of its own;
// it takes that view's size. `Box` (and `Press`, `Row`, `Field`) draw a plain box with the same cut.
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type ColorValue, type LayoutChangeEvent, type StyleProp, type TextInputProps, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop, ClipPath, G } from 'react-native-svg';

import { colors, radius } from '../theme';

type Paint = ColorValue;
export type Tone = 'steel' | 'live' | 'chrome' | 'red' | 'quiet';
/** The outline: top left and bottom right cut by `c`, `i` in from the edge. */
export const cut = (w: number, h: number, c: number, i = 0) => `M${c + i * 0.42} ${i}H${w - i}V${h - c - i * 0.42}L${w - c - i * 0.42} ${h - i}H${i}V${c + i * 0.42}Z`;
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
/** The two cuts alone, struck brighter than the line. */
const Strike = ({ w, h, c, color }: { w: number; h: number; c: number; color: string }) => <Path d={`M${c} .6L.6 ${c}M${w - 0.6} ${h - c}L${w - c} ${h - 0.6}`} stroke={color} strokeWidth={1.4} />;
const EDGE = [[0, '#E9EFF5'], [0.14, '#5B6672'], [0.38, '#262C33'], [0.62, '#1B2026'], [0.88, '#6E7986'], [1, '#F3F7FA']] as const;
const LIVE = [[0, colors.hot], [0.18, colors.accent], [0.46, '#3A0D09'], [0.7, '#1B2026'], [1, '#A9B4C0']] as const;
const STEEL = [[0, '#181C22'], [0.46, '#0C0E12'], [1, '#090A0D']] as const;
const CHROME = [[0, '#FFFFFF'], [0.38, '#E6ECF1'], [0.72, '#BCC6D0'], [1, '#8996A3']] as const;
const RED = [[0, '#FF8468'], [0.3, '#FF4632'], [0.62, '#EC2A18'], [1, '#A3170C']] as const;
const stops = (s: readonly (readonly [number, string])[]) => s.map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />);

export function Panel({ tone = 'steel', corner = 14, tint }: { tone?: Tone; corner?: number; /** The light in the corners, where it says something. */ tint?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [at, { w, h }] = useSize();
  const c = cornerOf(corner, w, h), solid = tone === 'chrome' || tone === 'red', light = tint ?? colors.accent, on = tone === 'live';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} {...at}>
      {w > 0 && h > 0 && (
        <Svg width={w} height={h}>
          <Defs>
            <LinearGradient id={`${id}e`} x1="0" y1="0" x2="1" y2="1">{stops(on ? LIVE : EDGE)}</LinearGradient>
            <LinearGradient id={`${id}f`} x1="0" y1="0" x2={solid ? '0.06' : '0.4'} y2="1">{stops(tone === 'chrome' ? CHROME : tone === 'red' ? RED : STEEL)}</LinearGradient>
            <RadialGradient id={`${id}a`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={on ? 230 : 120}><Stop offset="0" stopColor={light} stopOpacity={on ? 0.42 : 0.24} /><Stop offset="1" stopColor={light} stopOpacity="0" /></RadialGradient>
            <RadialGradient id={`${id}b`} gradientUnits="userSpaceOnUse" cx={w} cy={h} r={on ? 220 : 150}><Stop offset="0" stopColor={light} stopOpacity={on ? 0.24 : 0.14} /><Stop offset="1" stopColor={light} stopOpacity="0" /></RadialGradient>
            <ClipPath id={`${id}c`}><Path d={cut(w, h, c, 1)} /></ClipPath>
          </Defs>
          {solid ? <Path d={cut(w, h, c)} fill={`url(#${id}f)`} /> : (
            <>
              <Path d={cut(w, h, c)} fill={`url(#${id}e)`} opacity={tone === 'quiet' ? 0.55 : 1} />
              <Path d={cut(w, h, c, 1)} fill={`url(#${id}f)`} />
              {tone !== 'quiet' && (
                <G clipPath={`url(#${id}c)`}>
                  <Rect width={w} height={h} fill={`url(#${id}a)`} /><Rect width={w} height={h} fill={`url(#${id}b)`} />
                  <Path d={`M${w * 0.62 + h * 0.24} 0H${w * 0.78 + h * 0.24}L${w * 0.78 - h * 0.24} ${h}H${w * 0.62 - h * 0.24}Z`} fill="#FFFFFF" opacity={on ? 0.05 : 0.03} />
                </G>
              )}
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
export function Shape({ fill, line, width = 1, dashed, corner = radius.md, lit, glow }: { fill?: Paint | readonly string[]; line?: Paint; width?: number; dashed?: boolean; corner?: number; lit?: string; glow?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, ''), many = Array.isArray(fill) ? (fill as readonly string[]) : null, stroke = line ? width : 0;
  return (
    <Drawn>{(w, h) => {
      const c = cornerOf(corner, w, h), d = cut(w, h, c, stroke / 2);
      return (
        <>
          {(many || glow) && <Defs>
            {many && <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0.75" y2="1">{many.map((x, k) => <Stop key={k} offset={k / (many.length - 1)} stopColor={x} />)}</LinearGradient>}
            {glow && <RadialGradient id={`${id}g`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={Math.max(150, w * 0.6)}><Stop offset="0" stopColor={glow} stopOpacity={0.3} /><Stop offset="1" stopColor={glow} stopOpacity="0" /></RadialGradient>}
          </Defs>}
          <Path d={d} fill={many ? `url(#${id}f)` : (fill as string) ?? 'none'} />
          {glow && <Path d={d} fill={`url(#${id}g)`} />}
          {stroke > 0 && <Path d={d} fill="none" stroke={line as string} strokeWidth={stroke} strokeDasharray={dashed ? [5, 4] : undefined} />}
          {lit && <Strike w={w} h={h} c={c} color={lit} />}
        </>
      );
    }}</Drawn>
  );
}

/** The same outline over a view that clips what it holds (a picture, a wheel): the two corners take the colour it lies on. */
export function Frame({ corner = radius.md, line, width = 1, lit }: { corner?: number; line?: Paint; width?: number; lit?: string }) {
  const ground = useContext(Ground);
  return (
    <Drawn>{(w, h) => {
      const c = cornerOf(corner, w, h);
      return (
        <>
          <Path d={`M0 0H${c}L0 ${c}ZM${w} ${h}H${w - c}L${w} ${h - c}Z`} fill={ground} />
          {line && <Path d={cut(w, h, c, width / 2)} fill="none" stroke={line as string} strokeWidth={width} />}
          {lit && <Strike w={w} h={h} c={c} color={lit} />}
        </>
      );
    }}</Drawn>
  );
}

/**
 * Takes the colour, border and corner out of a style and draws them as the cut outline: `borderRadius` is how much is cut off.
 * Nothing in the app is round; a style without a `borderRadius` is left alone.
 */
export function cutOf(flat: ViewStyle): { style: ViewStyle; back: ReactNode; front: ReactNode; ground?: string } {
  if (!flat.borderRadius || typeof flat.borderRadius !== 'number' || flat.borderRadius <= 2) return { style: flat, back: null, front: null };
  const { borderRadius, backgroundColor, borderWidth, borderColor, borderStyle, ...style } = flat;
  const line = borderWidth && borderColor && borderColor !== 'transparent' ? borderColor as Paint : undefined, width = Math.max(0.75, (borderWidth as number) || 0);
  const clips = flat.overflow === 'hidden', fill = backgroundColor === 'transparent' ? undefined : backgroundColor as Paint;
  return {
    style: clips ? { ...style, backgroundColor } : style,
    back: clips ? null : <Shape fill={fill} line={line} width={width} dashed={borderStyle === 'dashed'} corner={borderRadius} />,
    front: clips ? <Frame corner={borderRadius} line={line} width={width} /> : null,
    // What lies on it needs its colour for its own corners; a see-through one passes on the colour under it.
    ground: typeof fill === 'string' && /^#[0-9a-f]{6}$/i.test(fill) ? fill : undefined,
  };
}

export const On = ({ ground, children }: { ground?: string; children: ReactNode }) => (ground ? <Ground.Provider value={ground}>{children}</Ground.Provider> : <>{children}</>);

/** A view whose colour, border and corner are drawn cut. */
export function Box({ style, children, ...rest }: ViewProps & { ref?: Ref<View> }) {
  const x = cutOf(StyleSheet.flatten(style) ?? {});
  return <View {...rest} style={x.style}>{x.back}<On ground={x.ground}>{children}</On>{x.front}</View>;
}

/** The same for a view that moves: `style` is what it looks like, `moving` what the animation drives. */
export function MovingBox({ style, moving, children, ...rest }: Omit<ComponentProps<typeof Animated.View>, 'style'> & { style?: StyleProp<ViewStyle>; moving?: AnimatedStyle<ViewStyle>; children?: ReactNode }) {
  const x = cutOf(StyleSheet.flatten(style) ?? {});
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
/** A text field in a cut box. */
export function Field({ style, ref, ...rest }: TextInputProps & { ref?: Ref<TextInput> }) {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>, outer: Record<string, unknown> = { justifyContent: 'center' }, text: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) (PLACE.includes(k) || /^(border|backgroundColor|opacity)/.test(k) ? outer : text)[k] = v;
  return <Box style={outer as ViewStyle}><TextInput {...rest} ref={ref} style={[text as TextStyle, 'height' in flat || 'minHeight' in flat ? { flexGrow: 1 } : null]} /></Box>;
}
