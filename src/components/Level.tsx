// Time as a level: the screen is full of light and its surface sinks as the time runs, green to red in a rest, the colour of the
// phase in cardio. It lies under everything on the screen. The last seconds beat through it, and what follows is a strike of
// lightning (Lightning).
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

import type { PhaseKind } from '../domain/intervals';
import { alpha, phaseTint } from '../theme';

/** The light over the surface, in points. */
const HAZE = 72;

export const PHASE: Record<PhaseKind, { a: string; label: string }> = {
  warmup: { a: phaseTint.warmup, label: 'Warm-up' }, work: { a: phaseTint.work, label: 'Work' }, recovery: { a: phaseTint.recovery, label: 'Recover' }, cooldown: { a: phaseTint.cooldown, label: 'Cool-down' },
};
/** A rest on its way back to work: from the green of recovering, through amber, to the red. `gone` 0 to 1. */
export function restColor(gone: number) {
  const g = Math.round(Math.min(1, Math.max(0, gone / 0.92)) * 40) / 40, hue = 147 - 142 * g ** 1.15, l = 0.6, c = 0.4 * (0.92 + 0.08 * g);
  const f = (n: number) => { const k = (n + hue / 30) % 12; return Math.round(255 * (l - c * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** What is over of a phase, 0 to 1, running on the UI thread; `on` is the phase. Another one fills it again. */
export function useGone(on: string | number, seconds: number, left: number, running: boolean) {
  const gone = useSharedValue(0), now = 1 - Math.min(1, left / Math.max(1, seconds));
  useEffect(() => {
    if (running) gone.set(withSequence(withTiming(now, { duration: 320, easing: Easing.out(Easing.cubic) }), withTiming(1, { duration: Math.max(0, left * 1000 - 320), easing: Easing.linear, reduceMotion: ReduceMotion.Never })));
    else gone.set(now);
    return () => cancelAnimation(gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set again only when another phase is on, or the clock stops or goes on
  }, [on, seconds, running]);
  return gone;
}

/** Fills what holds it. `gone`: what is over of the time, 0 to 1. `strike`: the second of the last ones, null before them. */
export function Level({ gone, color, strike }: { gone: SharedValue<number>; color: string; strike: number | null }) {
  const { height } = useWindowDimensions(), still = useReducedMotion();
  const beat = useSharedValue(0);
  useEffect(() => { if (strike === null) return; beat.set(withSequence(withTiming(1, { duration: 0 }), withTiming(0, { duration: 760, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }))); }, [strike, beat]);
  const sinks = useAnimatedStyle(() => ({ transform: [{ translateY: gone.get() * height }] }));
  const last = strike === null ? 0 : 0.22;
  const beats = useAnimatedStyle(() => ({ opacity: (still ? 0.25 : 0.6) * beat.get() + last }));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, sinks]}>
        <LinearGradient colors={[alpha(color, 0), alpha(color, 0.34)]} style={{ position: 'absolute', left: 0, right: 0, top: -HAZE, height: HAZE }} />
        <LinearGradient colors={[alpha(color, 0.72), alpha(color, 0.46), alpha(color, 0.34)]} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2, backgroundColor: color }} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, beats]}><LinearGradient colors={[alpha(color, 0.1), alpha(color, 0.8)]} style={StyleSheet.absoluteFill} /></Animated.View>
    </View>
  );
}
