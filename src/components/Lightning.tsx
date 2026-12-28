// Time to work: lightning over the whole screen, from above its top edge to under its bottom one, and it is gone in little more than
// a second. A bolt comes down one side, one down the other, then all of them at once. The strikes are pictures (loaded while the rest
// or the cardio still runs) that one clock on the UI thread only lights and moves; nothing under them is kept from a finger.
import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';

import { useStore } from '../store';
import { colors } from '../theme';
import { hold, Picture } from './deck/Picture';
import { ease, fall } from './Opening';

const BOLTS = { one: require('../../assets/lightning/one.webp'), two: require('../../assets/lightning/two.webp'), all: require('../../assets/lightning/all.webp') };
/** The moments, in milliseconds: down the left, down the right, all of it, it is over. */
const ONE = 30, TWO = 150, ALL = 290, GONE = 1250;

/** Loads the strikes ahead of the moment they are for. */
export function useBolts(soon: boolean) {
  useEffect(() => {
    if (!soon) return;
    const leave = Object.values(BOLTS).map((src) => hold(src, () => {}));
    return () => leave.forEach((f) => f());
  }, [soon]);
}

/** How many rests ran out before your eyes (RestEngine). The workout strikes for them itself: on a phone it is a screen of its own,
 *  over everything the app draws around the screens. */
export const useStrikes = create<{ n: number }>(() => ({ n: 0 }));
export const Strikes = memo(function Strikes() {
  const n = useStrikes((x) => x.n), [seen, setSeen] = useState(n);
  useBolts(useStore((s) => s.rest.endsAt !== null));
  return n > seen ? <Lightning key={n} done={() => setSeen(n)} /> : null;
});

export function Lightning({ done }: { done?: () => void }) {
  const still = useReducedMotion();
  // Seen from the other side now and then, so it is not the same strike every time.
  const [side] = useState(() => (Math.random() < 0.5 ? 1 : -1));
  const t = useSharedValue(0);
  // One strike from beginning to end, whatever is drawn again around it.
  const over = useRef(done);
  useEffect(() => { over.current = done; });
  useEffect(() => {
    const end = () => over.current?.();
    t.set(withTiming(GONE, { duration: GONE, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (whole) => { if (whole) scheduleOnRN(end); }));
  }, [t]);
  const dark = useAnimatedStyle(() => ({ opacity: (still ? 0.5 : 0.94) * ease(0, 30, t.get()) * (1 - ease(ALL + 340, GONE - 100, t.get())) }));
  const one = useAnimatedStyle(() => ({ opacity: still ? 0 : fall(t.get(), ONE, 90), transform: [{ scaleX: side }] }));
  const two = useAnimatedStyle(() => ({ opacity: still ? 0 : fall(t.get(), TWO, 90), transform: [{ scaleX: side }] }));
  // It stands, drops once, strikes the same way again and dies.
  const all = useAnimatedStyle(() => {
    const q = t.get() - ALL;
    return { opacity: q < 0 ? 0 : still ? fall(q, 0, 320) : q < 110 ? 1 : q < 150 ? 0.45 : q < 260 ? 1 : Math.exp((260 - q) / 190), transform: [{ scaleX: side * (1 + (still ? 0 : 0.03 * ease(0, 700, q))) }, { scaleY: 1 + (still ? 0 : 0.03 * ease(0, 700, q)) }] };
  });
  // The whole screen lights up once.
  const flash = useAnimatedStyle(() => ({ opacity: (still ? 0.15 : 0.62) * fall(t.get(), ALL, 150) }));
  const shakes = useAnimatedStyle(() => { const q = t.get() - ALL, s = still || q < 0 ? 0 : 12 * Math.exp(-q / 130); return { transform: [{ translateX: s * Math.sin(q / 11) }, { translateY: s * Math.cos(q / 9) }] }; });
  return (
    <View testID="lightning" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden', zIndex: 80 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.black }, dark]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent }, flash]} />
      {/* A little larger than the screen, so its shake never shows an edge. */}
      <Animated.View style={[styles.over, shakes]}>
        <Animated.View style={[StyleSheet.absoluteFill, one]}><Picture src={BOLTS.one} style={StyleSheet.absoluteFill} /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, two]}><Picture src={BOLTS.two} style={StyleSheet.absoluteFill} /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, all]}><Picture src={BOLTS.all} style={StyleSheet.absoluteFill} /></Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ over: { position: 'absolute', left: -14, right: -14, top: -14, bottom: -14 } });
