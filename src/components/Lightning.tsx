// Time to work: lightning strikes the screen, twice, and it is gone in under a second. The bolts are drawn anew each time; one
// clock on the UI thread lights them, and nothing under them is kept from a finger.
import { memo, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';

import { colors } from '../theme';
import { Picture } from './deck/Picture';
import { ease, fall, PICS } from './Opening';

/** The moments, in milliseconds: the first strike, the second and harder one, it is over. */
const FIRST = 40, SECOND = 210, GONE = 1000;
type Point = [number, number];

/** A jagged line between two points: halved again and again, each half thrown a little aside. */
function jag(a: Point, b: Point, wild: number): Point[] {
  let line = [a, b];
  for (let off = Math.hypot(b[0] - a[0], b[1] - a[1]) * wild; off > 2.5; off *= 0.52) {
    line = line.flatMap((p, i) => {
      const q = line[i + 1];
      if (!q) return [p];
      const d = (Math.random() - 0.5) * 2 * off, len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, at = 0.4 + Math.random() * 0.2;
      return [p, [p[0] + (q[0] - p[0]) * at - ((q[1] - p[1]) / len) * d, p[1] + (q[1] - p[1]) * at + ((q[0] - p[0]) / len) * d] as Point];
    });
  }
  return line;
}
const path = (line: Point[]) => line.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

interface Bolt { trunk: string; arms: string[] }
/** One bolt from above the screen to where it hits, with arms that leave it on the way down. */
function bolt(from: Point, to: Point, arms: number): Bolt {
  const trunk = jag(from, to, 0.11);
  return { trunk: path(trunk), arms: Array.from({ length: arms }, (_, k) => {
    const p = trunk[Math.floor(trunk.length * (0.12 + (0.7 * (k + Math.random() * 0.6)) / arms))], side = k % 2 ? 1 : -1, long = (to[1] - from[1]) * (0.12 + 0.16 * Math.random());
    return path(jag(p, [p[0] + side * long * (0.5 + 0.6 * Math.random()), p[1] + long], 0.13));
  }) };
}

/** Light around a white core: the same line, thinner and brighter each time. */
const COATS = [{ w: 46, o: 0.07 }, { w: 26, o: 0.13 }, { w: 13, o: 0.3 }, { w: 6.5, o: 0.95 }];
function Drawn({ b, width, height, thick }: { b: Bolt; width: number; height: number; thick: number }) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      {COATS.map(({ w, o }) => <Path key={w} d={b.trunk + b.arms.join('')} stroke={colors.accent} strokeOpacity={o} strokeWidth={w * thick * 0.6} strokeLinejoin="round" fill="none" />)}
      {COATS.map(({ w, o }) => <Path key={w} d={b.trunk} stroke={colors.accent} strokeOpacity={o} strokeWidth={w * thick} strokeLinejoin="round" fill="none" />)}
      <Path d={b.arms.join('')} stroke="#FFFFFF" strokeWidth={1.3 * thick} strokeLinejoin="miter" fill="none" />
      <Path d={b.trunk} stroke="#FFFFFF" strokeWidth={3.2 * thick} strokeLinejoin="miter" fill="none" />
    </Svg>
  );
}

/** What flies off where it hits. */
function Spark({ t, at, angle, far }: { t: SharedValue<number>; at: Point; angle: number; far: number }) {
  const flies = useAnimatedStyle(() => {
    const q = Math.max(0, t.get() - SECOND), out = 1 - Math.exp(-q / 160);
    return { opacity: q > 0 ? Math.exp(-q / 210) : 0, transform: [{ translateX: Math.cos(angle) * far * out }, { translateY: Math.sin(angle) * far * out + 0.00042 * q * q }, { rotate: `${angle}rad` }, { scaleX: 1 - 0.7 * out }] };
  });
  return <Animated.View style={[{ position: 'absolute', left: at[0] - 13, top: at[1] - 1, width: 26, height: 2, backgroundColor: '#FFD9D3' }, flies]} />;
}

/** How many rests ran out before your eyes (RestEngine). The workout strikes for them itself: on a phone it is a screen of its own,
 *  over everything the app draws around the screens. */
export const useStrikes = create<{ n: number }>(() => ({ n: 0 }));
export const Strikes = memo(function Strikes() {
  const n = useStrikes((x) => x.n), [seen, setSeen] = useState(n);
  return n > seen ? <Lightning key={n} done={() => setSeen(n)} /> : null;
});

export function Lightning({ done }: { done?: () => void }) {
  const still = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [{ hit, one, two, sparks }] = useState(() => {
    const hit: Point = [width * (0.42 + 0.16 * Math.random()), height * 0.64], side = Math.random() < 0.5 ? 0.2 : 0.8;
    return {
      hit, one: bolt([width * side, -20], [hit[0] + (side - 0.5) * 90, height * 0.5], 4), two: bolt([width * (1 - side), -20], hit, 7),
      sparks: Array.from({ length: 16 }, (_, i) => ({ angle: -Math.PI * (0.04 + (0.92 * (i + Math.random())) / 16), far: 60 + 130 * Math.random() })),
    };
  });
  const t = useSharedValue(0);
  useEffect(() => { t.set(withTiming(GONE, { duration: GONE, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, () => { if (done) scheduleOnRN(done); })); }, [t, done]);
  const dark = useAnimatedStyle(() => ({ opacity: (still ? 0.4 : 0.9) * ease(0, 30, t.get()) * (1 - ease(SECOND + 120, 820, t.get())) }));
  const first = useAnimatedStyle(() => ({ opacity: still ? 0 : fall(t.get(), FIRST, 55) }));
  // The second one flickers as it dies.
  const second = useAnimatedStyle(() => { const q = t.get() - SECOND; return { opacity: q < 0 ? 0 : still ? fall(q, 0, 260) : q < 70 ? 1 : q < 105 ? 0.35 : q < 160 ? 1 : Math.exp((160 - q) / 120) }; });
  const flash = useAnimatedStyle(() => ({ opacity: (still ? 0.15 : 1) * Math.min(0.85, 0.45 * fall(t.get(), FIRST, 60) + 0.8 * fall(t.get(), SECOND, 110)) }));
  const burn = useAnimatedStyle(() => ({ opacity: fall(t.get(), SECOND, 260), transform: [{ scale: 0.7 + 0.5 * ease(SECOND, SECOND + 300, t.get()) }] }));
  const shakes = useAnimatedStyle(() => { const q = t.get() - SECOND, s = still || q < 0 ? 0 : 10 * Math.exp(-q / 110); return { transform: [{ translateX: s * Math.sin(q / 11) }, { translateY: s * Math.cos(q / 9) }] }; });
  return (
    <View testID="lightning" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden', zIndex: 80 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dark]} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent }, flash]} />
      <Animated.View style={[StyleSheet.absoluteFill, shakes]}>
        <Animated.View style={[{ position: 'absolute', left: hit[0] - 450, top: hit[1] - 280, width: 900, height: 560 }, burn]}><Picture src={PICS.glow} style={StyleSheet.absoluteFill} /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, first]}><Drawn b={one} width={width} height={height} thick={0.7} /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, second]}><Drawn b={two} width={width} height={height} thick={1.15} /></Animated.View>
        {!still && sparks.map((s, i) => <Spark key={i} t={t} at={hit} {...s} />)}
      </Animated.View>
    </View>
  );
}
