// His eyes as a timer: the ones of the icon, their seven lines lit when it starts and going out one by one, from the outside
// in. They ignite, look around, blink, and a pulse of light runs through them every second; a line that goes out is thrown off;
// the last seconds beat. Pictures that are only lit, moved and coloured, on one clock on the UI thread, as in the opening.
import { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import type { PhaseKind } from '../domain/intervals';
import { phaseTint } from '../theme';
import { Picture } from './deck/Picture';
import { ease, fall, PICS, spark } from './Opening';

const BAR = require('../../assets/eyes/bar.webp');
const LINES = [
  require('../../assets/eyes/line0.webp'), require('../../assets/eyes/line1.webp'), require('../../assets/eyes/line2.webp'), require('../../assets/eyes/line3.webp'),
  require('../../assets/eyes/line4.webp'), require('../../assets/eyes/line5.webp'), require('../../assets/eyes/line6.webp'),
];
/** In points of the opening: an eye's picture, from the middle to the middle of an eye, and both from end to end. */
const EYE = { w: 116, h: 84 }, APART = 63.4, BOTH = 224;
/** How long a line takes to be thrown off, in milliseconds. */
const THROWN = 480;
/** How high they stand in a place this wide. */
export const visorHeight = (width: number) => (width * EYE.h) / BOTH;

export const PHASE: Record<PhaseKind, { a: string; label: string }> = {
  warmup: { a: phaseTint.warmup, label: 'Warm-up' }, work: { a: phaseTint.work, label: 'Work' }, recovery: { a: phaseTint.recovery, label: 'Recover' }, cooldown: { a: phaseTint.cooldown, label: 'Cool-down' },
};
/** A rest on its way back to work: from the green of recovering, through amber, to the red. `gone` 0 to 1. */
export function restColor(gone: number) {
  const g = Math.round(Math.min(1, Math.max(0, gone / 0.92)) * 40) / 40, hue = 147 - 142 * g ** 1.15, l = 0.6, c = 0.4 * (0.92 + 0.08 * g);
  const f = (n: number) => { const k = (n + hue / 30) % 12; return Math.round(255 * (l - c * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
}

interface Clock { /** Milliseconds since they were first there, and when this phase lit them. */ t: SharedValue<number>; born: SharedValue<number>; /** What is gone, 0 to 1. */ gone: SharedValue<number>; anger: SharedValue<number>; /** 1 when a last second strikes, dying away. */ beat: SharedValue<number>; awake: SharedValue<number>; still: boolean }

/** One line in both eyes. `i` 0 is by the nose. */
function useLine(i: number, k: Clock) {
  const out = useSharedValue(0);
  useAnimatedReaction(() => k.gone.get() >= 1 - i / 7, (off, was) => {
    if (off !== was) out.set(was === null || k.still ? Number(off) : withTiming(Number(off), { duration: off ? THROWN : 200, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }));
  });
  const lit = useAnimatedStyle(() => {
    // Once thrown off it is back in its place, dark, for the beats to light.
    const o = out.get(), far = o < 1 ? o : 0, on = k.still ? 1 : spark(k.t.get() - k.born.get(), 190 + i * 85);
    return { opacity: Math.max(on * (1 - o) ** 1.3 * (0.55 + 0.45 * k.awake.get()), 0.95 * k.beat.get()), transform: [{ translateX: 44 * far }, { translateY: 8 * far }, { scaleX: 1 + 0.25 * far }] };
  });
  const hot = useAnimatedStyle(() => {
    const o = out.get(), at = ((k.t.get() / 1000) % 1) * 11 - (6 - i), run = k.still ? 0 : 0.8 * Math.exp(-at * at * 0.9) * k.awake.get() * (o === 0 ? 1 : 0);
    return { opacity: Math.max(run, o > 0 && o < 1 ? 1 - o : 0, 0.8 * k.beat.get() ** 3) };
  });
  return { lit, hot };
}

function OneEye({ side, s, tint, k, lines }: { side: 1 | -1; /** Points to a point of the opening. */ s: number; tint: string; k: Clock; lines: ReturnType<typeof useLine>[] }) {
  const full = StyleSheet.absoluteFill;
  const place: ViewStyle = { position: 'absolute', top: 0, left: ((BOTH - EYE.w) / 2 + side * APART) * s, width: EYE.w * s, height: EYE.h * s };
  // The lid, and the inner end that goes down as he gets angry.
  const look = useAnimatedStyle(() => {
    const t = k.t.get(), q = t - k.born.get(), m = k.anger.get(), n = t % 6300, n2 = t % 14700;
    const blink = k.still ? 0 : Math.max(Math.exp(-(((n - 5200) / 62) ** 2)), Math.exp(-(((n2 - 9480) / 55) ** 2)));
    const lid = (k.still ? 1 : 0.05 + 0.95 * ease(0, 240, q)) * (1 - 0.94 * blink) * (0.42 + 0.58 * k.awake.get()) * (1 - 0.14 * m) * (1 + 0.1 * k.beat.get());
    return { transform: [{ scaleX: side }, { rotate: `${-0.13 * m - 0.05 * k.beat.get()}rad` }, { scaleY: lid }] };
  });
  const bar = useAnimatedStyle(() => ({ opacity: (k.still ? 1 : spark(k.t.get() - k.born.get(), 60)) * (0.6 + 0.4 * k.awake.get()) }));
  const white = useAnimatedStyle(() => ({ opacity: Math.max(k.still ? 0 : 0.9 * fall(k.t.get() - k.born.get(), 60, 260), 0.7 * k.beat.get() ** 2) }));
  const aura = useAnimatedStyle(() => ({ opacity: Math.min(1, (0.5 + 0.12 * Math.sin(k.t.get() / 640) + 0.5 * k.beat.get()) * k.awake.get() + 0.15) }));
  return (
    <Animated.View style={[place, look]}>
      <Animated.View style={[{ position: 'absolute', left: (EYE.w - 300) * s / 2, top: (EYE.h - 260) * s / 2, width: 300 * s, height: 260 * s }, aura]}><Picture src={PICS.aura} tint={tint} style={full} /></Animated.View>
      {LINES.map((src, i) => <Picture key={i} src={src} tint={tint} style={[full, { opacity: 0.13 }]} />)}
      <Animated.View style={[full, bar]}><Picture src={BAR} tint={tint} style={full} /><Animated.View style={[full, white]}><Picture src={BAR} tint="#FFFFFF" style={full} /></Animated.View></Animated.View>
      {LINES.map((src, i) => <Animated.View key={i} style={[full, lines[i].lit]}><Picture src={src} tint={tint} style={full} /><Animated.View style={[full, lines[i].hot]}><Picture src={src} tint="#FFFFFF" style={full} /></Animated.View></Animated.View>)}
    </Animated.View>
  );
}

/** What is over of a phase, 0 to 1, running on the UI thread; `on` is the phase. */
export function useGone(on: string | number, seconds: number, left: number, running: boolean) {
  const gone = useSharedValue(0), now = 1 - Math.min(1, left / Math.max(1, seconds));
  useEffect(() => {
    gone.set(now);
    if (running) gone.set(withTiming(1, { duration: left * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    return () => cancelAnimation(gone);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set again only when another phase is on, or the clock stops or goes on
  }, [on, seconds, running]);
  return gone;
}

/** `gone`: what is over of the time, 0 to 1. `phase`: another one lights them anew. `anger` 0 to 1. `strike`: the second of the last ones, null before them. */
export function Visor({ width, gone, tint, anger, running, phase, strike }: { width: number; gone: SharedValue<number>; tint: string; anger: number; running: boolean; phase: string | number; strike: number | null }) {
  const still = useReducedMotion(), s = width / BOTH;
  const t = useSharedValue(0), born = useSharedValue(0), mad = useSharedValue(anger), beat = useSharedValue(0), awake = useSharedValue(running ? 1 : 0);
  useEffect(() => { t.set(withTiming(36e5, { duration: 36e5, easing: Easing.linear, reduceMotion: ReduceMotion.Never })); return () => cancelAnimation(t); }, [t]);
  useEffect(() => { born.set(t.get()); }, [phase, born, t]);
  useEffect(() => { mad.set(withTiming(anger, { duration: 700 })); }, [anger, mad]);
  useEffect(() => { awake.set(withTiming(running ? 1 : 0, { duration: 320 })); }, [running, awake]);
  useEffect(() => { if (strike === null || !running) return; beat.set(1); beat.set(withTiming(0, { duration: 620, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never })); }, [strike, running, beat]);
  const k: Clock = { t, born, gone, anger: mad, beat, awake, still };
  const l0 = useLine(0, k), l1 = useLine(1, k), l2 = useLine(2, k), l3 = useLine(3, k), l4 = useLine(4, k), l5 = useLine(5, k), l6 = useLine(6, k);
  const lines = [l0, l1, l2, l3, l4, l5, l6];
  // Where he looks: ahead, to one side, to the other; closer to you as the time runs out, and trembling in the last seconds.
  const head = useAnimatedStyle(() => {
    if (still) return { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };
    const now = t.get(), n = now % 11000, side = ease(2300, 2650, n) - 2 * ease(4300, 4700, n) + ease(6500, 6850, n), b = beat.get();
    return { transform: [{ translateX: 9 * side * awake.get() * (1 - 0.7 * mad.get()) + 5 * b * Math.sin(now / 13) }, { translateY: 2.5 * Math.sin(now / 1100) }, { scale: 0.94 + 0.06 * mad.get() + 0.05 * b }] };
  });
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height: visorHeight(width) }}>
      <Animated.View style={[StyleSheet.absoluteFill, head]}>{([-1, 1] as const).map((side) => <OneEye key={side} side={side} s={s} tint={tint} k={k} lines={lines} />)}</Animated.View>
    </View>
  );
}

/** The light of the phase on the dark behind them. */
export const Glow = ({ width, tint }: { width: number; tint: string }) => (
  <View pointerEvents="none" style={{ position: 'absolute', left: -width * 0.6, top: -40, width: width * 2.2, height: 620, opacity: 0.3 }}><Picture src={PICS.glow} tint={tint} style={StyleSheet.absoluteFill} /></View>
);
