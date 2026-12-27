// The live cardio screen's visuals: a gauge of steel blades that runs out on the UI thread, light in the phase's
// colour with a breathing guide in recovery, the whole session as a skyline of blades, cut steel buttons and hold-to-end.
import * as Haptics from 'expo-haptics';
import { useEffect, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import type { PhaseKind } from '../domain/intervals';
import { colors } from '../theme';
import { Frame, MovingBox, Panel } from './Panel';

/** Red is work, chrome is breath; warming up heats towards the red and cooling down turns to steel. */
export const PHASE: Record<PhaseKind, { a: string; b: string; glow: string; label: string }> = {
  warmup: { a: '#FFB09C', b: '#FF6A4A', glow: '#7E3423', label: 'Warm-up' },
  work: { a: '#FF3B2A', b: '#C2150A', glow: '#C2221A', label: 'Work' },
  recovery: { a: '#E9EFF5', b: '#8F9AA5', glow: '#6B7682', label: 'Recover' },
  cooldown: { a: '#A9B4BF', b: '#59636E', glow: '#3E4751', label: 'Cool-down' },
};

const ACircle = Animated.createAnimatedComponent(Circle);
/** Blades in the gauge, and the dark cut between two of them, in points. */
const BLADES = 60, CUT = 3;

/**
 * A ring that drains from `from` to empty over `seconds`, animated entirely on the UI thread.
 * `running` false freezes it where it is.
 */
function useDrain(from: number, seconds: number, running: boolean, key: string | number) {
  const p = useSharedValue(from);
  useEffect(() => {
    cancelAnimation(p);
    p.set(from);
    if (running && seconds > 0) p.set(withTiming(0, { duration: seconds * 1000, easing: Easing.linear }));
  }, [key, running]);
  return p;
}

export function PhaseRings({ size, kind, phaseLeft, phaseSeconds, sessionLeft, sessionSeconds, running, phaseKey, children }: {
  size: number; kind: PhaseKind; phaseLeft: number; phaseSeconds: number; sessionLeft: number; sessionSeconds: number; running: boolean; phaseKey: number; children?: ReactNode;
}) {
  const wide = 30, thin = 3, c = size / 2;
  const rO = c - wide / 2 - 6, rI = rO - wide / 2 - 12;
  const cO = 2 * Math.PI * rO, cI = 2 * Math.PI * rI, pitch = cO / BLADES;
  // Fractions remaining; they count down linearly to the end of the phase / session.
  const phase = useDrain(phaseSeconds ? phaseLeft / phaseSeconds : 0, phaseLeft, running, `${phaseKey}`);
  const session = useDrain(sessionSeconds ? sessionLeft / sessionSeconds : 0, sessionLeft, running, `${phaseKey}`);
  const outer = useAnimatedProps(() => ({ strokeDashoffset: cO * (1 - phase.get()) }));
  const inner = useAnimatedProps(() => ({ strokeDashoffset: cI * (1 - session.get()) }));
  // The edge of what is left: one white-hot blade.
  const tip = useAnimatedStyle(() => ({ opacity: phase.get() > 0.004 ? 1 : 0, transform: [{ rotate: `${360 * phase.get()}deg` }] }));
  const p = PHASE[kind], turn = { rotation: -90, origin: `${c}, ${c}` };
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={p.a} /><Stop offset="1" stopColor={p.b} /></LinearGradient>
          <LinearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#F3F7FA" /><Stop offset="0.3" stopColor="#4A535D" /><Stop offset="0.62" stopColor="#1B2026" /><Stop offset="0.88" stopColor="#6E7986" /><Stop offset="1" stopColor="#E9EFF5" /></LinearGradient>
          <LinearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.5" /><Stop offset="0.42" stopColor="#FFFFFF" stopOpacity="0.04" /><Stop offset="0.5" stopColor="#000000" stopOpacity="0.42" /><Stop offset="1" stopColor="#000000" stopOpacity="0" /></LinearGradient>
        </Defs>
        <Circle cx={c} cy={c} r={c - 1} stroke="url(#rim)" strokeWidth={1.5} fill="#07080A" fillOpacity={0.72} />
        <Circle cx={c} cy={c} r={rO} stroke="#1E242B" strokeWidth={wide} fill="none" />
        <ACircle cx={c} cy={c} r={rO} stroke="url(#ring)" strokeWidth={wide} fill="none" strokeDasharray={cO} animatedProps={outer} {...turn} />
        <Circle cx={c} cy={c} r={rO} stroke="url(#gloss)" strokeWidth={wide} fill="none" />
        {/* The cuts between the blades, over everything, so the edge that moves is cut too. */}
        <Circle cx={c} cy={c} r={rO} stroke="#07080A" strokeWidth={wide + 1} fill="none" strokeDasharray={[CUT, pitch - CUT]} strokeDashoffset={CUT / 2} {...turn} />
        <Circle cx={c} cy={c} r={rI} stroke="#262C33" strokeWidth={thin} fill="none" />
        <ACircle cx={c} cy={c} r={rI} stroke="#DDE5EC" strokeWidth={thin} fill="none" strokeDasharray={cI} animatedProps={inner} {...turn} />
      </Svg>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center' }, tip]}>
        <View style={{ marginTop: 2, width: 4, height: wide + 8, backgroundColor: '#FFFFFF', shadowColor: p.a, shadowOpacity: 1, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } }} />
      </Animated.View>
      {children}
    </View>
  );
}

/** Light behind the rings in the phase colour; it breathes (4 s in, 4 s out) during recovery. */
export function Ambient({ kind, pulseKey }: { kind: PhaseKind; pulseKey: number }) {
  const reduced = useReducedMotion();
  const breathe = useSharedValue(1);
  const burst = useSharedValue(1); // 1 = finished, so nothing shows until a phase changes
  useEffect(() => {
    cancelAnimation(breathe);
    if (kind === 'recovery' && !reduced) {
      breathe.set(withRepeat(withSequence(withTiming(1.12, { duration: 4000, easing: Easing.inOut(Easing.sin) }), withTiming(0.92, { duration: 4000, easing: Easing.inOut(Easing.sin) })), -1));
    } else breathe.set(withTiming(1, { duration: 600 }));
  }, [kind]);
  useEffect(() => {
    if (reduced || !pulseKey) return;
    burst.set(0);
    burst.set(withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [pulseKey]);
  const glow = useAnimatedStyle(() => ({ transform: [{ scale: breathe.get() }] }));
  const ring = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - burst.get()), transform: [{ scale: 0.8 + 0.7 * burst.get() }] }));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {(Object.keys(PHASE) as PhaseKind[]).map((k) => (
        <Animated.View key={k} style={[StyleSheet.absoluteFill, glow, { opacity: k === kind ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 700 } as any]}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id={`g-${k}`} cx="50%" cy="42%" r="55%">
                <Stop offset="0" stopColor={PHASE[k].glow} stopOpacity={0.55} />
                <Stop offset="0.55" stopColor={PHASE[k].glow} stopOpacity={0.12} />
                <Stop offset="1" stopColor="#000000" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#g-${k})`} />
          </Svg>
        </Animated.View>
      ))}
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', marginTop: -60 }]}>
        <MovingBox style={{ width: 320, height: 320, borderRadius: 60, borderWidth: 3, borderColor: PHASE[kind].a }} moving={ring} />
      </View>
    </View>
  );
}

/** How tall a phase stands in the skyline. */
const TALL: Record<PhaseKind, number> = { warmup: 0.55, work: 1, recovery: 0.36, cooldown: 0.42 };
/** The whole session to scale, each phase a slanted blade as wide as it is long and as tall as it is hard. `at`: how far in it is (0 to 1), what is done goes dark. */
export function Skyline({ phases, height = 44, at }: { phases: { kind: PhaseKind; seconds: number }[]; height?: number; at?: number }) {
  const total = phases.reduce((n, x) => n + x.seconds, 0) || 1, W = 1000, lean = 60 * (height / 44) * 0.16, gap = Math.min(6, 240 / phases.length);
  const starts = phases.map((_, i) => (phases.slice(0, i).reduce((n, q) => n + q.seconds, 0) / total) * W);
  return (
    <View style={{ height }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none">
        <Defs>{(Object.keys(PHASE) as PhaseKind[]).map((k) => <LinearGradient key={k} id={`sky-${k}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={PHASE[k].a} /><Stop offset="1" stopColor={PHASE[k].b} stopOpacity={0.55} /></LinearGradient>)}</Defs>
        {phases.map((p, i) => {
          const a = starts[i], w = (p.seconds / total) * W;
          const top = height * (1 - TALL[p.kind]), l = Math.min(lean, w * 0.4), done = at !== undefined && (a + w) / W <= at + 0.0005;
          return <Path key={i} d={`M${a + l} ${top}H${Math.max(a + l + 1, a + w - gap)}L${Math.max(a + 1, a + w - gap - l)} ${height}H${a}Z`} fill={done ? '#2A3037' : `url(#sky-${p.kind})`} />;
        })}
        {at !== undefined && <Rect x={Math.min(W - 6, at * W)} y={0} width={6} height={height} fill="#FFFFFF" />}
      </Svg>
    </View>
  );
}

/** One blade per round: done (chrome), current (wide, in the phase's colour), ahead (dark steel). */
export function RoundDots({ rounds, current, done, tint }: { rounds: number; current: number; done: number; tint: string }) {
  if (rounds <= 1) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', maxWidth: 300 }}>
      {Array.from({ length: rounds }, (_, i) => {
        const isDone = i < done;
        const isCur = i + 1 === current;
        return (
          <View key={i} style={[{
            height: 12, width: isCur ? 30 : 9, transform: [{ skewX: '-18deg' }],
            backgroundColor: isCur ? tint : isDone ? '#DDE5EC' : '#2A3037',
            transitionProperty: ['width', 'backgroundColor'], transitionDuration: 320,
          } as any]} />
        );
      })}
    </View>
  );
}

/** A steel plate that holds what the session says now. */
export function Glass({ children, style, round }: { children: ReactNode; style?: StyleProp<ViewStyle>; round?: boolean }) {
  return <View style={style}><Panel tone={round ? 'quiet' : 'steel'} corner={round ? 10 : 14} />{children}</View>;
}

/** A cut steel icon button, red or chrome when it is the main one; `label` is what VoiceOver reads, since the icon alone says nothing. */
export function GlassButton({ size, onPress, children, tone = 'quiet', label }: { size: number; onPress: () => void; children: ReactNode; tone?: 'quiet' | 'red' | 'chrome'; label: string }) {
  const s = useSharedValue(1);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => s.set(withTiming(0.95, { duration: 110 }))}
      onPressOut={() => s.set(withSpring(1, { duration: 380, dampingRatio: 0.8 }))}
      onPress={() => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); onPress(); }}>
      <Animated.View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, st]}>
        <Panel tone={tone} corner={size * 0.24} />
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** Hold for 0.8 s to confirm; it fills with red from below while held. With VoiceOver (or Switch Control),
 * a double-tap is already deliberate, so it confirms at once; a finger on the screen still has to hold. */
export function HoldButton({ size, onConfirm, children, label }: { size: number; onConfirm: () => void; children: ReactNode; label: string }) {
  const fill = useSharedValue(0);
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: size * (1 - fill.get()) }] }));
  const done = () => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    onConfirm();
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onAccessibilityTap={done}
      onPressIn={() => {
        fill.set(withTiming(1, { duration: 800, easing: Easing.linear }, (finished) => {
          'worklet';
          if (finished) scheduleOnRN(done);
        }));
      }}
      onPressOut={() => {
        cancelAnimation(fill);
        fill.set(withTiming(0, { duration: 200 }));
      }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Panel tone="quiet" corner={size * 0.24} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent, opacity: 0.6 }, rise]} />
        <Frame corner={size * 0.24} />
        {children}
      </View>
    </Pressable>
  );
}
