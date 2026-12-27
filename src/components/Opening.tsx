// What Beyond opens with: only his eyes. A spark in the middle of each, the band, its lines one by one in a mixed order,
// each with a drum; dark; then full power and the light that comes out of them, and the app is there. One clock on the UI
// thread moves pictures that are only lit, turned and enlarged, so an app still loading behind it cannot hold it up.
// It plays when the app starts, not when it comes back, and not in the middle of a workout or of cardio.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { buzz, playOpening } from '../sound';
import { useStore } from '../store';
import { hold, Picture, shown } from './deck/Picture';

export const PICS = {
  bar: require('../../assets/opening/bar.webp'), eye: require('../../assets/opening/eye.webp'), aura: require('../../assets/opening/aura.webp'),
  glow: require('../../assets/opening/glow.webp'), rays: require('../../assets/opening/rays.webp'), spark: require('../../assets/opening/spark.webp'),
  flash: require('../../assets/opening/flash.webp'), blaze: require('../../assets/opening/blaze.webp'),
};
const LINES = [
  require('../../assets/opening/cell0.webp'), require('../../assets/opening/cell1.webp'), require('../../assets/opening/cell2.webp'), require('../../assets/opening/cell3.webp'),
  require('../../assets/opening/cell4.webp'), require('../../assets/opening/cell5.webp'), require('../../assets/opening/cell6.webp'),
];
const ALL: number[] = [...Object.values(PICS), ...LINES];

// The moments, in milliseconds, as they are in opening.m4a.
const FIRST = 880, EVERY = 125, DARK = 1800, BURST = 2000, LEAVE = 3040, GONE = 3520;
/** Each eye: which way it looks, when its spark comes, and the order its lines light up in. */
const EYES = [{ side: -1, spark: 220, order: [3, 0, 5, 1, 6, 2, 4] }, { side: 1, spark: 300, order: [2, 5, 0, 4, 1, 6, 3] }] as const;
type Eye = (typeof EYES)[number];
/** Drawn for a screen this wide, on a stage in its middle; from the middle to the middle of an eye. */
export const WIDE = 393, STAGE = 300, APART = 63.4;
/** How much of an eye's light is its band; the rest is its lines. */
const BAND = 0.39;

export const ease = (a: number, b: number, t: number) => { 'worklet'; const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/** 1 the moment it happens, then dying away. */
export const fall = (t: number, at: number, ms: number) => { 'worklet'; return t < at ? 0 : Math.exp((at - t) / ms); };
export const slow = (x: number) => { 'worklet'; return 1 - (1 - Math.min(1, Math.max(0, x))) ** 3; };
/** A lamp that stutters before it holds. */
export const spark = (t: number, at: number) => { 'worklet'; const q = t - at; return q < 0 ? 0 : q < 38 ? 1 : q < 95 ? 0.08 : q < 130 ? 0.75 : q < 190 ? 0.2 : 1; };
const lineAt = (i: number) => { 'worklet'; return FIRST + i * EVERY; };
/** What was lit before the dark, going out. */
const before = (t: number) => { 'worklet'; return t >= BURST ? 0 : 1 - ease(DARK, DARK + 40, t); };
/** How far the band has opened from the middle of the eye, 0 to 1. */
const opened = (t: number, at: number) => { 'worklet'; return Math.min(1, 0.17 + 1.12 * slow((t - at - 190) / 330)); };
const bandLevel = (t: number, at: number) => { 'worklet'; return before(t) * spark(t, at) * (1.05 + 0.4 * fall(t, at + 190, 120)); };
const lineLevel = (t: number, i: number) => {
  'worklet';
  const q = t - lineAt(i);
  return q < 0 ? 0 : before(t) * (q < 30 ? 0.9 : q < 62 ? 0.12 : 0.95 + 0.8 * fall(q, 62, 90));
};
const breath = (t: number) => { 'worklet'; return 0.1 * Math.sin((t - BURST) / 210) * ease(BURST + 300, BURST + 500, t); };
/** The red around an eye. */
const auraLevel = (t: number, at: number) => {
  'worklet';
  const lit = t >= BURST ? 0.92 + 0.5 * fall(t, BURST, 260) : BAND * bandLevel(t, at) * opened(t, at) + (1 - BAND) * before(t) * Math.min(7, Math.max(0, (t - FIRST) / EVERY)) / 7;
  return lit * (0.6 + 0.3 * ease(880, 1660, t) + 1.3 * fall(t, BURST, 420) + 0.3 * ease(BURST, BURST + 400, t) + breath(t));
};
const glowLevel = (t: number) => { 'worklet'; return 1.67 * (t < BURST ? 0.1 * ease(FIRST, 1660, t) * before(t) : 0.1 + 0.52 * fall(t, BURST, 420) + 0.3 * breath(t)); };

/** A picture on the stage: `x` and `y` from its middle. */
export const box = (x: number, y: number, width: number, height: number): ViewStyle => ({ position: 'absolute', left: WIDE / 2 + x - width / 2, top: STAGE / 2 + y - height / 2, width, height });

/** A picture that is only lit, `level` 0 to 1 at each moment; `white`, how white-hot it is. */
export function Light({ t, src, level, white, style }: { t: SharedValue<number>; src: number; level: (t: number) => number; white?: (t: number) => number; style: ViewStyle }) {
  const lit = useAnimatedStyle(() => ({ opacity: Math.min(1, level(t.get())) }));
  const hot = useAnimatedStyle(() => ({ opacity: white ? white(t.get()) : 0 }));
  return (
    <Animated.View style={[style, lit]}>
      <Picture src={src} style={StyleSheet.absoluteFill} />
      {white && <Animated.View style={[StyleSheet.absoluteFill, hot]}><Picture src={src} tint="#E3F1FF" style={StyleSheet.absoluteFill} /></Animated.View>}
    </Animated.View>
  );
}

/** One eye and what comes out of it. The left one is the right one in a mirror. */
function OneEye({ t, eye: { side, spark: at, order } }: { t: SharedValue<number>; eye: Eye }) {
  const mirror: ViewStyle = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, transform: [{ scaleX: side }] };
  const lamp = box(APART, 0, 116, 84);
  const beams = useAnimatedStyle(() => {
    const q = t.get() - BURST;
    return {
      opacity: q < 0 ? 0 : (1 - Math.min(1, q / 1000)) ** 1.5,
      transform: [{ rotate: `${(0.05 * Math.max(0, q)) / 900}rad` }, { scale: 1 + 0.36 * slow(q / 900) }],
    };
  });
  // The band opens from the middle out: its window grows while what is behind it keeps its size.
  const window = useAnimatedStyle(() => ({ transform: [{ scaleX: opened(t.get(), at) }] }));
  const inside = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 / opened(t.get(), at) }] }));
  return (
    <View style={mirror}>
      <Animated.View style={[box(APART, 0, 720, 720), beams]}><Picture src={PICS.rays} style={StyleSheet.absoluteFill} /></Animated.View>
      <Light t={t} src={PICS.aura} style={box(APART, 0, 300, 260)} level={(now) => { 'worklet'; return auraLevel(now, at); }} />
      <Light t={t} src={PICS.flash} style={box(APART, 0, 320, 180)} level={(now) => { 'worklet'; return 0.55 * fall(now, BURST, 45); }} />
      <Animated.View style={[lamp, { overflow: 'hidden' }, window]}>
        <Animated.View style={[StyleSheet.absoluteFill, inside]}>
          <Light t={t} src={PICS.bar} style={StyleSheet.absoluteFill}
            level={(now) => { 'worklet'; return bandLevel(now, at); }} white={(now) => { 'worklet'; return 1 - 0.92 * ease(at + 260, at + 560, now); }} />
        </Animated.View>
      </Animated.View>
      {order.map((line, i) => (
        <Light key={line} t={t} src={LINES[line]} style={lamp}
          level={(now) => { 'worklet'; return lineLevel(now, i); }} white={(now) => { 'worklet'; return 0.75 * fall(now, lineAt(i), 125); }} />
      ))}
      <Light t={t} src={PICS.eye} style={lamp} level={(now) => { 'worklet'; return now < BURST ? 0 : 0.92 + 0.5 * fall(now, BURST, 260); }} />
      <Light t={t} src={PICS.blaze} style={box(APART, 0, 240, 200)} level={(now) => { 'worklet'; return 1.15 * fall(now, BURST, 230); }} />
      <Light t={t} src={PICS.spark} style={box(APART, 0, 360, 150)} level={(now) => { 'worklet'; return spark(now, at) * (1 - ease(at + 240, at + 560, now)); }} />
    </View>
  );
}

function Scene({ done }: { done: () => void }) {
  const { width, height } = useWindowDimensions();
  const t = useSharedValue(0), there = useSharedValue(1);
  const stop = useRef<(() => void) | null>(null);
  const over = useRef(false);
  const loaded = useSyncExternalStore(
    useCallback((changed: () => void) => { const drop = ALL.map((src) => hold(src, changed)); return () => drop.forEach((off) => off()); }, []),
    () => ALL.every((src) => shown(src) !== null), () => false);

  // iOS can start the app behind the others (a reminder answered from its notification): it waits to be looked at.
  const [seen, setSeen] = useState(() => AppState.currentState !== 'background');
  useEffect(() => {
    if (seen) return;
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'background') setSeen(true); });
    return () => sub.remove();
  }, [seen]);

  /** `ms` to fade what is left of it, when it is ended early. */
  const end = useCallback((ms = 0) => {
    if (over.current) return;
    over.current = true;
    stop.current?.();
    there.set(withTiming(0, { duration: ms }, () => { scheduleOnRN(done); }));
  }, [done, there]);

  // The clock starts with the sound, so the drums fall on the lines.
  useEffect(() => {
    if (!loaded || !seen) return;
    stop.current = playOpening((seconds) => {
      if (over.current) return;
      t.set(seconds * 1000);
      t.set(withTiming(GONE, { duration: Math.max(0, GONE - seconds * 1000), easing: Easing.linear }, (whole) => { if (whole) scheduleOnRN(end); }));
    });
    return () => stop.current?.();
  }, [loaded, seen, t, end]);
  // Whatever goes wrong with a picture, the app is not kept behind it.
  useEffect(() => {
    if (loaded || !seen) return;
    const late = setTimeout(() => end(), 2500);
    return () => clearTimeout(late);
  }, [loaded, seen, end]);
  useAnimatedReaction(() => t.get() >= BURST, (now, was) => { if (now && was === false) scheduleOnRN(buzz, 'boom'); });

  const dark = useAnimatedStyle(() => ({ opacity: there.get() * (1 - ease(LEAVE + 170, GONE, t.get())) }));
  const camera = useAnimatedStyle(() => {
    const now = t.get(), q = now - BURST, hit = now - lineAt(Math.min(6, Math.max(0, Math.floor((now - FIRST) / EVERY))));
    const shake = q > 0 ? 8 * Math.exp(-q / 110) * Math.sin(q / 15) : hit < 0 ? 0 : 1.6 * Math.exp(-hit / 38) * Math.sin(hit / 9);
    const near = (q > 0 ? 1.07 - 0.07 * slow(q / 700) : 1.02 + 0.05 * ease(300, BURST, now)) * (1 + 3.2 * Math.min(1, Math.max(0, (now - LEAVE) / 520)) ** 3);
    return { opacity: 1 - ease(LEAVE + 60, LEAVE + 290, now), transform: [{ translateX: shake * 0.4 }, { translateY: shake - 6 }, { scale: (near * width) / WIDE }] };
  });
  return (
    <Animated.View testID="opening" accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: '#000', overflow: 'hidden' }, dark]}>
      <Animated.View style={[{ position: 'absolute', left: (width - WIDE) / 2, top: (height - STAGE) / 2, width: WIDE, height: STAGE }, camera]}>
        {loaded && <>
          <Light t={t} src={PICS.glow} style={box(0, 4, 900, 560)} level={(now) => { 'worklet'; return glowLevel(now); }} />
          {EYES.map((eye) => <OneEye key={eye.side} t={t} eye={eye} />)}
        </>}
      </Animated.View>
      <Pressable accessibilityRole="button" accessibilityLabel="Skip" style={StyleSheet.absoluteFill} onPress={() => end(180)} />
    </Animated.View>
  );
}

let played = false; // once each time the app starts, whatever is drawn again later
export function Opening() {
  const reduced = useReducedMotion();
  const [on, setOn] = useState(() => { const s = useStore.getState(); return !played && !s.activeSession && !s.cardioRun; });
  useEffect(() => { played = true; }, []);
  const done = useCallback(() => setOn(false), []);
  return on && !reduced ? <Scene done={done} /> : null;
}
