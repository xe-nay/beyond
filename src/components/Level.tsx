// Time as a level: the screen is full of light and its surface sinks as the time runs, green to red in a rest, the colour of the
// phase in cardio. It lies under everything on the screen. The last seconds beat through it, and what follows is a strike of
// lightning (Lightning). A gradient is painted by the phone's processor, the whole screen at a time, so none here ever changes
// its colour: under a shade of black painted once lies one plain colour, and only that one moves and changes, on the UI thread.
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolateColor, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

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

const HEAT_AT = Array.from({ length: 13 }, (_, i) => i / 12), HEAT = HEAT_AT.map(restColor);
/** What the black lets through of the colour: nothing far above the surface, most of it at the surface, a third at the bottom. */
const dim = (...through: number[]) => through.map((x) => alpha('#000000', 1 - x)) as [string, string, ...string[]];
const OVER = dim(0, 0.34), UNDER = dim(0.72, 0.46, 0.34), DEEP = [0, 0.35, 1] as const;
/** The line of the surface. */
const EDGE = 2;

/** Fills what holds it, over black. `gone`: what is over of the time, 0 to 1. `color`: without one, a rest's own, green to red.
 *  `strike`: the second of the last ones, null before them. */
export const Level = memo(function Level({ gone, color, strike }: { gone: SharedValue<number>; color?: string; strike: number | null }) {
  const { height } = useWindowDimensions(), still = useReducedMotion();
  const beat = useSharedValue(0);
  useEffect(() => { if (strike === null) return; beat.set(withSequence(withTiming(1, { duration: 0 }), withTiming(0, { duration: 760, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }))); }, [strike, beat]);
  const sinks = useAnimatedStyle(() => ({ transform: [{ translateY: gone.get() * height }], backgroundColor: color ?? interpolateColor(gone.get(), HEAT_AT, HEAT) }));
  const last = strike === null ? 0 : 0.22;
  const beats = useAnimatedStyle(() => ({ opacity: (still ? 0.25 : 0.6) * beat.get() + last }));
  const hot = color ?? HEAT[HEAT.length - 1];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: -HAZE, bottom: 0 }, sinks]}>
        <LinearGradient colors={OVER} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: HAZE }} />
        <LinearGradient colors={UNDER} locations={DEEP} style={{ position: 'absolute', left: 0, right: 0, top: HAZE + EDGE, bottom: 0 }} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, beats]}><LinearGradient colors={[alpha(hot, 0.1), alpha(hot, 0.8)]} style={StyleSheet.absoluteFill} /></Animated.View>
    </View>
  );
});
