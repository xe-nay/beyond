// The rest is over: his eyes open on you, narrow, and fire. The pictures and the lights are the opening's; one clock on the UI
// thread, a little over a second, and nothing under it is kept from a finger.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { colors } from '../theme';
import { hold, Picture, shown } from './deck/Picture';
import { APART, box, ease, fall, Light, PICS, slow, STAGE, WIDE } from './Opening';

/** The moments, in milliseconds: the eyes are narrow, they fire, the workout shows again, it is over. */
const NARROW = 180, FIRE = 460, LEAVE = 760, GONE = 1260;
const USED = [PICS.eye, PICS.aura, PICS.glow, PICS.rays, PICS.flash, PICS.blaze];

function FuriousEye({ t, side, still }: { t: SharedValue<number>; side: 1 | -1; still: boolean }) {
  const mirror: ViewStyle = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, transform: [{ scaleX: side }] };
  // The inner end goes down and the lids come together: that is the fury.
  const glare = useAnimatedStyle(() => {
    const now = t.get(), mad = still ? 0.6 : ease(NARROW, FIRE, now);
    return { transform: [{ rotate: `${-0.3 * mad}rad` }, { scaleX: 1 + 0.12 * mad }, { scaleY: (still ? 1 : 0.06 + 0.94 * ease(0, 150, now)) * (1 - 0.24 * mad) }] };
  });
  const beams = useAnimatedStyle(() => { const q = t.get() - FIRE; return { opacity: q < 0 ? 0 : (1 - Math.min(1, q / 700)) ** 1.4, transform: [{ scale: 1 + 0.5 * slow(q / 700) }] }; });
  return (
    <View style={mirror}>
      <Animated.View style={[box(APART, 0, 720, 720), beams]}><Picture src={PICS.rays} style={StyleSheet.absoluteFill} /></Animated.View>
      <Light t={t} src={PICS.aura} style={box(APART, 0, 300, 260)} level={(now) => { 'worklet'; return 0.5 * ease(0, FIRE, now) + 0.9 * fall(now, FIRE, 380); }} />
      <Animated.View style={[box(APART, 0, 116, 84), glare]}>
        <Light t={t} src={PICS.eye} style={StyleSheet.absoluteFill} level={(now) => { 'worklet'; return 0.85 * ease(0, 120, now) + 0.5 * fall(now, FIRE, 300); }} white={(now) => { 'worklet'; return 0.9 * fall(now, FIRE, 110); }} />
      </Animated.View>
      <Light t={t} src={PICS.flash} style={box(APART, 0, 320, 180)} level={(now) => { 'worklet'; return 0.6 * fall(now, FIRE, 60); }} />
      <Light t={t} src={PICS.blaze} style={box(APART, 0, 240, 200)} level={(now) => { 'worklet'; return 1.15 * fall(now, FIRE, 230); }} />
    </View>
  );
}

/** Keeps the pictures ready while a workout is on, so his eyes are there the moment they are needed. */
export function useFuryReady(on: boolean) {
  return useSyncExternalStore(
    useCallback((changed: () => void) => { if (!on) return () => {}; const drop = USED.map((src) => hold(src, changed)); return () => drop.forEach((off) => off()); }, [on]),
    () => on && USED.every((src) => shown(src) !== null), () => false);
}

export function RestFury({ done }: { done: () => void }) {
  const still = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const t = useSharedValue(0);
  useEffect(() => { t.set(withTiming(GONE, { duration: GONE, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, () => { scheduleOnRN(done); })); }, [t, done]);
  const dark = useAnimatedStyle(() => ({ opacity: 0.96 * ease(0, 70, t.get()) * (1 - ease(LEAVE, GONE, t.get())) }));
  const red = useAnimatedStyle(() => ({ opacity: (still ? 0.18 : 0.6) * fall(t.get(), FIRE, 130) }));
  const camera = useAnimatedStyle(() => {
    const now = t.get(), q = now - FIRE, shake = still ? 0 : q > 0 ? 11 * Math.exp(-q / 120) * Math.sin(q / 14) : 1.4 * ease(NARROW, FIRE, now) * Math.sin(now / 9);
    const near = still ? 1.2 : 1.12 + 0.16 * ease(0, FIRE, now) + 3 * Math.min(1, Math.max(0, (now - LEAVE) / 480)) ** 3;
    return { opacity: 1 - ease(LEAVE + 60, GONE - 60, now), transform: [{ translateX: shake * 0.4 }, { translateY: shake }, { scale: (near * width) / WIDE }] };
  });
  return (
    <View testID="rest-fury" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dark]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent }, red]} />
      <Animated.View style={[{ position: 'absolute', left: (width - WIDE) / 2, top: (height - STAGE) / 2, width: WIDE, height: STAGE }, camera]}>
        <Light t={t} src={PICS.glow} style={box(0, 4, 900, 560)} level={(now) => { 'worklet'; return 0.15 * ease(0, FIRE, now) + 0.9 * fall(now, FIRE, 420); }} />
        <FuriousEye t={t} side={-1} still={still} /><FuriousEye t={t} side={1} still={still} />
      </Animated.View>
    </View>
  );
}
