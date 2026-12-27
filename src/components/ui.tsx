import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type Insets, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { cubicBezier, Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { useStore } from '../store';
import { swipedRecently } from '../swipeGuard';
import { alpha, colors, radius, space, type } from '../theme';
import { Figure, useStage } from './Figure';
import { Icon, type IconName } from './Icon';
import { Box, cutOf, Field, MovingBox, On, Panel, sideOf, type Side } from './Panel';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
// CSS-transition form of the same curve; native Reanimated rejects a 'cubic-bezier(...)' string.
export const UI_EASE = cubicBezier(0.23, 1, 0.32, 1);
const OUTER = ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'width', 'height', 'aspectRatio', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'position', 'top', 'left', 'right', 'bottom', 'maxWidth', 'minWidth'] as const;
export const tap = () => Platform.OS !== 'web' && Haptics.selectionAsync().catch(() => {});
export const thud = () => Platform.OS !== 'web' && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

export function Screen({ children, style, padded = true, bleed, ref }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean; /** It starts under the status bar (its first child is a Hero). */ bleed?: boolean; ref?: Ref<ScrollView> }) {
  // Room for the tab bar, and for the live session dock above it while a session is open.
  const live = useStore((s) => !!s.cardioRun || s.sessions.some((x) => x.id === s.activeSession && !x.finishedAt));
  const { top } = useSafeAreaInsets();
  const page = (
    <ScrollView
      ref={ref}
      // iOS does not count the title bar in the scroll range, and would stop with the page's top behind it.
      scrollToOverflowEnabled={!!ref}
      style={{ flex: 1, backgroundColor: colors.black }}
      contentInsetAdjustmentBehavior={bleed ? 'never' : 'automatic'}
      contentContainerStyle={[padded && { padding: space.lg, paddingBottom: live ? 190 : 120, gap: space.lg }, style]}
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
  // What scrolls up fades out under the clock.
  return bleed ? <View style={{ flex: 1 }}>{page}<LinearGradient pointerEvents="none" colors={[colors.black, 'transparent']} locations={[0.35, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top + 10 }} /></View> : page;
}

export function T({ children, style, v = 'body', color, numberOfLines, fit }: { children: ReactNode; style?: StyleProp<TextStyle>; v?: keyof typeof type; color?: string; numberOfLines?: number; /** One line, a little smaller where it would not fit. */ fit?: boolean }) {
  return <Text numberOfLines={fit ? 1 : numberOfLines} adjustsFontSizeToFit={fit} minimumFontScale={fit ? 0.75 : undefined} style={[{ color: color ?? colors.text }, type[v] as TextStyle, style]}>{children}</Text>;
}

/** Scales to 0.97 on press-in (120 ms, ease-out), the press commits on release. */
const FINGER = 44;
export function Press({ children, onPress, style, disabled, haptic = true, onLongPress, hitSlop, label, side, onPressIn, onPressOut }: {
  /** Where it stands in a row of cut ones (Panel). */ side?: Side;
  children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; disabled?: boolean; haptic?: boolean; onLongPress?: () => void; hitSlop?: number | Insets; label?: string;
  /** For press-and-hold controls (held down, let go). */
  onPressIn?: () => void; onPressOut?: () => void;
}) {
  const [down, setDown] = useState(false), [small, setSmall] = useState<Insets>();
  // Sizing and placement belong to the touch target; everything else to the scaling view.
  const flat = StyleSheet.flatten(style) ?? {};
  const outer: ViewStyle = {};
  for (const k of OUTER) if (k in flat) (outer as any)[k] = (flat as any)[k];
  const inner: ViewStyle = { ...flat, ...Object.fromEntries(OUTER.filter((k) => k in flat).map((k) => [k, undefined])) };
  // Fills the touch target, and is never lower than its content: `flex: 1` starts from no height at all, so on
  // iOS a button sharing a row had no height and what came under it was drawn over it (a browser hides this).
  if ('flex' in flat || 'height' in flat || 'aspectRatio' in flat) { inner.flexGrow = 1; inner.flexShrink = 1; }
  const box = cutOf(inner, { side, pressed: true });
  // With nothing to do it is only there to be read: no press, no button, and not faded like what is off for now.
  const idle = !onPress && !onLongPress && !onPressIn;
  return (
    <Pressable
      style={outer}
      disabled={disabled}
      onPressIn={idle ? undefined : () => { setDown(true); onPressIn?.(); }}
      onPressOut={() => { setDown(false); onPressOut?.(); }}
      onLongPress={onLongPress && (() => { if (!swipedRecently()) onLongPress(); })}
      // Whatever its size, it takes a finger: up to 44 points each way. Beside another one (8 apart) it stops half way; only a bare icon reaches further.
      hitSlop={hitSlop ?? small}
      onLayout={hitSlop === undefined ? (e) => { const { width: w, height: h } = e.nativeEvent.layout, x = Math.min(w < 28 ? 12 : 4, Math.max(0, (FINGER - w) / 2)), y = Math.min(12, Math.max(0, (FINGER - h) / 2)); if ((small?.left ?? 0) !== x || (small?.top ?? 0) !== y) setSmall({ left: x, right: x, top: y, bottom: y }); } : undefined}
      accessibilityRole={label && !idle ? 'button' : undefined}
      accessibilityLabel={label}
      accessibilityState={disabled ? { disabled: true } : undefined}
      pressRetentionOffset={12}
      onPress={idle ? undefined : () => {
        if (swipedRecently()) return;
        if (haptic) tap();
        onPress?.();
      }}>
      <Animated.View
        style={[
          box.style,
          { opacity: disabled ? 0.4 : 1, transform: [{ scale: down ? 0.97 : 1 }], transitionProperty: 'transform', transitionDuration: 120, transitionTimingFunction: UI_EASE } as any,
        ]}>
        {box.back}<On ground={box.ground}>{children}</On>{box.front}
      </Animated.View>
    </Pressable>
  );
}

export function Card({ children, style, onPress, onLongPress, live, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; onLongPress?: () => void; /** Lit red: what is on now. */ live?: boolean; tint?: string }) {
  const back = <Panel tone={live ? 'live' : onPress ? 'quiet' : 'steel'} tint={tint} />;
  return onPress || onLongPress
    ? <Press onPress={onPress} onLongPress={onLongPress} haptic={!!onPress} style={[styles.card, style]}>{back}<On ground="#0D0F13">{children}</On></Press>
    : <View style={[styles.card, style]}>{back}<On ground="#0D0F13">{children}</On></View>;
}

export function Button({ title, icon, onPress, kind = 'primary', style, disabled, small, side }: {
  side?: Side;
  title?: string; icon?: IconName; onPress?: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'lime' | 'danger'; style?: StyleProp<ViewStyle>; disabled?: boolean; small?: boolean;
}) {
  const tone = ({ primary: 'red', lime: 'chrome', secondary: 'quiet', danger: 'quiet', ghost: null } as const)[kind];
  const fg = kind === 'primary' || kind === 'lime' ? colors.black : kind === 'danger' ? colors.red : colors.text;
  return (
    // Read as its title alone (VoiceOver, and the walkthrough), not the icon's name and the title together.
    <Press onPress={onPress} disabled={disabled} label={title} style={[styles.button, small && styles.small, !title && { paddingHorizontal: 0, width: small ? 40 : 52 }, style]}>
      {tone && <Panel tone={tone} corner={small ? 8 : 12} side={side} />}
      {icon && <Icon name={icon} color={fg} size={small ? 15 : 18} />}
      {title && <T v="headline" color={fg} fit style={[{ flexShrink: 1 }, small && { fontSize: 15 }]}>{title}</T>}
    </Press>
  );
}

/** A small shortcut with an icon, a title and one line under it. `tint`: the line lit too, when something is due. */
export function Shortcut({ icon, title, sub, onPress, quiet, tint, side }: { side?: Side; icon: IconName; title: string; sub: string; onPress: () => void; /** The icon grey instead of cyan. */ quiet?: boolean; tint?: boolean }) {
  return (
    <Press onPress={onPress} label={`${title}, ${sub}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md }}>
      <Panel tone={tint ? 'live' : 'quiet'} corner={12} side={side} />
      <Icon name={icon} size={18} color={quiet && !tint ? colors.dim : colors.cyan} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="headline" numberOfLines={1}>{title}</T>
        <T v="footnote" color={tint ? colors.cyan : colors.dim} numberOfLines={1}>{sub}</T>
      </View>
    </Press>
  );
}

export function Row({ children, style, gap = space.md }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <Box style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</Box>;
}

export function Stat({ label, value, unit, color, small }: { label: string; value: string | number; unit?: string; color?: string; small?: boolean }) {
  return (
    <View style={{ gap: 2 }}>
      <T v="caption" color={colors.faint}>{label}</T>
      <Row gap={4} style={{ alignItems: 'baseline' }}>
        <T v={small ? 'title' : 'big'} color={color} style={type.num}>{value}</T>
        {unit && <T v="label" color={colors.dim}>{unit}</T>}
      </Row>
    </View>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <T v="caption" color={colors.faint}>{title}</T>
        {action}
      </Row>
      {children}
    </View>
  );
}

/** Segmented control: a plate that slides to the new option, cut as the end of the row it reaches. */
export function Segmented<V extends string | number>({ options, value, onChange, style }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void; style?: StyleProp<ViewStyle> }) {
  const [w, setW] = useState(0);
  // No pill when the value matches no option (a mixed choice).
  const found = options.findIndex((o) => o.value === value);
  const i = Math.max(0, found);
  const seg = w / options.length;
  const reduced = useReducedMotion(), x = useSharedValue(-1);
  useEffect(() => { if (w > 0) x.set(x.get() < 0 || reduced ? seg * i : withSpring(seg * i, { duration: 340, dampingRatio: 0.9 })); }, [i, seg, w, reduced, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(0, x.get()) }] }));
  return (
    <Box side="all" style={[styles.segment, style]} onLayout={(e) => setW(e.nativeEvent.layout.width - 6)}>
      {w > 0 && found >= 0 && <MovingBox side={sideOf(i, options.length)} style={[styles.pill, { width: seg }]} moving={pill} />}
      {options.map((o) => (
        <Pressable key={String(o.value)} style={styles.segmentItem} onPress={() => { if (o.value !== value) { tap(); onChange(o.value); } }}>
          <Animated.Text numberOfLines={1} style={[type.footnote, { fontWeight: '600', color: o.value === value ? colors.text : colors.dim, transitionProperty: 'color', transitionDuration: 180 } as any]}>{o.label}</Animated.Text>
        </Pressable>
      ))}
    </Box>
  );
}

/** On or off: a thin line and a square on it. Off, the square is hollow at the start of a grey line; on, it is lit at the end of a red one. */
export function Toggle({ value, onChange, tint = colors.cyan, label }: { value: boolean; onChange: (v: boolean) => void; tint?: string; label?: string }) {
  const reduced = useReducedMotion(), at = useSharedValue(value ? 1 : 0);
  useEffect(() => { at.set(reduced ? (value ? 1 : 0) : withSpring(value ? 1 : 0, { duration: 260, dampingRatio: 1 })); }, [value, reduced, at]);
  const run = SWITCH.w - SWITCH.knob;
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: run * at.get() }] }));
  const lit = useAnimatedStyle(() => ({ opacity: at.get() }));
  const line = useAnimatedStyle(() => ({ transform: [{ translateX: -run * (1 - at.get()) }] }));
  return (
    <Pressable onPress={() => { tap(); onChange(!value); }} hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} style={{ width: SWITCH.w, height: 28, justifyContent: 'center' }}>
      <View style={styles.wire}><Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: tint }, line]} /></View>
      <Animated.View style={[styles.knob, knob]}><Animated.View style={[styles.knobLit, { backgroundColor: tint, shadowColor: tint }, lit]} /></Animated.View>
    </Pressable>
  );
}
const SWITCH = { w: 44, knob: 16 };

export function Chip({ label, active, onPress, onLongPress, icon }: { label: string; active?: boolean; onPress?: () => void; onLongPress?: () => void; icon?: IconName }) {
  return (
    <Press onPress={onPress} onLongPress={onLongPress} style={[styles.chip, active && { backgroundColor: colors.cyanSoft, borderColor: alpha(colors.cyan, 0.5) }]}>
      {icon && <Icon name={icon} size={13} color={active ? colors.cyan : colors.dim} />}
      <T v="footnote" color={active ? colors.cyan : colors.dim} style={{ fontWeight: '500' }}>{label}</T>
    </Press>
  );
}

const ACircle = Animated.createAnimatedComponent(Circle);

/** Progress ring; the stroke animates on the UI thread when the value changes. */
export function Ring({ size = 120, stroke = 10, progress, color = colors.cyan, track = colors.surface3, children }: {
  size?: number; stroke?: number; progress: number; color?: string; track?: string; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const reduced = useReducedMotion();
  const p = useSharedValue(0);
  useEffect(() => {
    const v = Math.max(0, Math.min(1, progress));
    p.set(reduced ? v : withTiming(v, { duration: 600, easing: EASE_OUT }));
  }, [progress, reduced]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - p.get()) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <ACircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeDasharray={c} animatedProps={props} rotation={-90} origin={`${size / 2}, ${size / 2}`} />
      </Svg>
      {children}
    </View>
  );
}

export function Bar({ value, max, color = colors.cyan, height = 6 }: { value: number; max: number; color?: string; height?: number }) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <View style={{ height, borderRadius: 1, backgroundColor: colors.surface3, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: 1, backgroundColor: color, width: `${pct * 100}%`, transitionProperty: 'width', transitionDuration: 400 } as any]} />
    </View>
  );
}

/** Nothing here yet: he waits, sitting. */
export function Empty({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xxl }}>
      <Figure pic={useStage('sit')} width={150} />
      <T v="headline">{title}</T>
      {detail && <T v="label" color={colors.dim} style={{ textAlign: 'center', maxWidth: 280 }}>{detail}</T>}
      {action}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline }} />;
}

/** Number stepper: tap for one step, hold to repeat. */
/** Reads typed text as a number: "1,5" → 1.5. A value with a colon ("7:30", "1:05:00") as minutes and seconds. */
export function readTyped(text: string, clock = false) {
  const s = text.trim().replace(',', '.');
  if (!s) return null;
  if (s.includes(':')) {
    const parts = s.split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return null;
    return parts.reduce((n, x) => n * 60 + x, 0);
  }
  const n = parseFloat(s);
  // A plain number for a clock means minutes ("5" → 5:00).
  return Number.isFinite(n) ? (clock ? n * 60 : n) : null;
}

/**
 * − value +. Tap the value to type it instead; `clock` reads what is typed as minutes or M:SS
 * (for values kept in seconds).
 */
export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, format = (v: number) => String(Math.round(v * 100) / 100), label, big, clock }: {
  value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string; label?: string; big?: boolean; clock?: boolean;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 1000) / 1000));
  const [typing, setTyping] = useState<string | null>(null);
  const commit = () => {
    const n = typing === null ? null : readTyped(typing, clock);
    if (n !== null) onChange(clamp(n));
    setTyping(null);
  };
  const text = [big ? type.big : type.title, type.num, { minWidth: big ? 100 : 56, textAlign: 'center' as const, color: colors.text }];
  return (
    // flexGrow (not flex: 1) so it shares a row evenly but keeps its own height in a column.
    <View style={{ alignItems: 'center', gap: 6, flexGrow: 1, flexShrink: 1 }}>
      {label && <T v="caption" color={colors.faint}>{label}</T>}
      <Row gap={space.sm}>
        <Press onPress={() => onChange(clamp(value - step))} style={styles.step} hitSlop={6} label={`Less ${label ?? ''}`}><Icon name="minus" size={16} /></Press>
        {typing !== null ? (
          <Field
            autoFocus selectTextOnFocus value={typing} onBlur={commit} onSubmitEditing={commit}
            // Saved as it is typed (within range), so leaving the screen while typing keeps it.
            onChangeText={(v) => {
              setTyping(v);
              const n = readTyped(v, clock);
              if (n !== null && n >= min && n <= max) onChange(Math.round(n * 1000) / 1000);
            }}
            keyboardType={clock ? 'numbers-and-punctuation' : 'decimal-pad'} returnKeyType="done"
            style={[...text, { paddingVertical: 0, borderRadius: radius.sm, backgroundColor: colors.surface3 }]}
          />
        ) : (
          <Press onPress={() => setTyping(clock ? format(value) : String(value))} haptic={false} label={`${label ?? 'Value'} ${format(value)}, tap to type`}>
            <T v={big ? 'big' : 'title'} numberOfLines={1} style={[type.num, { minWidth: big ? 100 : 56, textAlign: 'center' }]}>{format(value)}</T>
          </Press>
        )}
        <Press onPress={() => onChange(clamp(value + step))} style={styles.step} hitSlop={6} label={`More ${label ?? ''}`}><Icon name="plus" size={16} /></Press>
      </Row>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: { padding: space.lg, gap: space.md },
  button: { height: 52, paddingHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  small: { height: 40, paddingHorizontal: space.lg },
  segment: { flexDirection: 'row', backgroundColor: colors.surface2, borderRadius: radius.pill, padding: 4, height: 38 },
  pill: { position: 'absolute', left: 3, top: 3, bottom: 3, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' },
  wire: { height: 2, backgroundColor: colors.surface3, overflow: 'hidden' },
  knob: { position: 'absolute', left: 0, top: 6, width: 16, height: 16, borderWidth: 2, borderColor: colors.steel, backgroundColor: colors.black },
  knobLit: { position: 'absolute', left: -2, top: -2, width: 16, height: 16, shadowOpacity: 0.7, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 32, borderRadius: radius.pill, backgroundColor: colors.surface2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  step: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
});

/** Page dots: the current page's dot stretches into a pill. */
export function PageDots({ count, index, color = colors.text }: { count: number; index: number; color?: string }) {
  return (
    <Row gap={6} style={{ justifyContent: 'center' }}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={[{
            height: 6, borderRadius: 1, width: i === index ? 18 : 6, backgroundColor: i === index ? color : alpha(color, 0.25),
            transitionProperty: ['width', 'backgroundColor'], transitionDuration: 260, transitionTimingFunction: UI_EASE,
          } as any]}
        />
      ))}
    </Row>
  );
}
