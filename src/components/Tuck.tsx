// A live session put away: pulled down it follows the finger and shrinks, turns to the steel of the strip on the tab bar and
// lands on it, and Yond's head catches it there. Opened, it comes out of the strip the same way. The app lies under it all
// the while. With Reduce Motion it only fades (the route's own animation).
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { alpha, colors } from '../theme';
import { caught, dockPlace, FACE, FACE_IN } from './dockPlace';
import { Frame, On } from './Panel';
import { thud } from './ui';
import { DockFace, DockPlate } from './WorkoutDock';

const SHEET = Easing.bezier(0.32, 0.72, 0, 1), OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** The head in flight is drawn this many times its size on the strip, so it is sharp while it is big. */
const BIG = 3;
const mix = (a: number, b: number, t: number) => { 'worklet'; return a + (b - a) * t; };

const Away = createContext<{ away: () => void; pull: () => ReturnType<typeof Gesture.Pan> } | null>(null);
/** Puts the session away. */
export const useAway = () => useContext(Away)!.away;
/** A part of the screen that can be pulled down to put it all away. */
export function Pull({ style, off = false, children }: { style?: StyleProp<ViewStyle>; /** While what is in it scrolls. */ off?: boolean; children: ReactNode }) {
  return <GestureDetector gesture={useContext(Away)!.pull().enabled(!off)}><View collapsable={false} style={style}>{children}</View></GestureDetector>;
}

export function Tuck({ onAway, children }: { onAway: () => void; children: ReactNode }) {
  const { width: W, height: H } = useWindowDimensions(), { bottom } = useSafeAreaInsets(), reduced = useReducedMotion();
  const D = dockPlace(W, H, bottom), leaving = useRef(false), [, fresh] = useState(0);
  // `down`: how far it is pulled. `into`: 0 the whole screen, 1 on the strip.
  const down = useSharedValue(0), into = useSharedValue(reduced ? 0 : 1);
  useEffect(() => { if (!reduced) into.set(withTiming(0, { duration: 440, easing: SHEET })); }, [into, reduced]);

  const land = () => {
    if (!reduced) { caught.set(withDelay(70, withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 700, easing: OUT })))); thud(); }
    onAway();
  };
  const away = () => {
    if (leaving.current) return;
    leaving.current = true;
    fresh((n) => n + 1); // the level it turns to is the one of now
    if (reduced) land();
    else into.set(withTiming(1, { duration: 400, easing: SHEET }, (done) => { if (done) scheduleOnRN(land); }));
  };
  const pull = () => Gesture.Pan().withTestId('tuck-pull').activeOffsetY(16).failOffsetY(-14).failOffsetX([-24, 24])
    .onUpdate((e) => down.set(reduced ? 0 : Math.max(0, e.translationY)))
    .onEnd((e) => {
      if (e.translationY > 110 || (e.velocityY > 650 && e.translationY > 24)) scheduleOnRN(away);
      else down.set(withSpring(0, { duration: 380, dampingRatio: 0.85, velocity: e.velocityY }));
    })
    .onFinalize((_, ended) => { if (!ended) down.set(withTiming(0, { duration: 200 })); });

  /** Where the screen is, `d` pulled and `t` on its way in. Each style reads the two itself: what is read in here would not move it. */
  const place = (d: number, t: number) => {
    'worklet';
    const s = 1 - 0.42 * Math.min(1, d / H);
    return { x: mix((W - W * s) / 2, D.x, t), y: mix(d * 0.9, D.y, t), w: mix(W * s, D.w, t), h: mix(H * s, D.h, t), t, d };
  };
  const dark = useAnimatedStyle(() => ({ opacity: interpolate(down.get(), [0, 320], [1, 0.45], 'clamp') * (1 - into.get()) }));
  const page = useAnimatedStyle(() => {
    const r = place(down.get(), into.get());
    return { opacity: interpolate(r.t, [0.4, 0.8], [1, 0], 'clamp'), transform: [{ translateX: r.x + (r.w - W) / 2 }, { translateY: r.y + (r.h - H) / 2 }, { scaleX: r.w / W }, { scaleY: r.h / H }] };
  });
  // Pulled, it goes dark, so his head stands out on it.
  const veil = useAnimatedStyle(() => ({ opacity: Math.max(interpolate(down.get(), [20, 220], [0, 0.7], 'clamp'), interpolate(into.get(), [0, 0.35], [0, 0.6], 'clamp')) }));
  const edge = useAnimatedStyle(() => ({ opacity: Math.max(interpolate(down.get(), [0, 40], [0, 1], 'clamp'), interpolate(into.get(), [0, 0.1], [0, 1], 'clamp')) }));
  const steel = useAnimatedStyle(() => {
    const r = place(down.get(), into.get());
    return { opacity: interpolate(r.t, [0.3, 0.8], [0, 1], 'clamp'), transform: [{ translateX: r.x + r.w / 2 - D.x - D.w / 2 }, { translateY: r.y + r.h / 2 - D.y - D.h / 2 }, { scaleX: r.w / D.w }, { scaleY: r.h / D.h }] };
  });
  const head = useAnimatedStyle(() => {
    const r = place(down.get(), into.get()), seen = Math.max(interpolate(r.d, [30, 150], [0, 1], 'clamp'), interpolate(r.t, [0.05, 0.4], [0, 1], 'clamp'));
    const x = mix(r.x + r.w / 2, D.x + FACE_IN + FACE / 2, r.t), y = mix(r.y + r.h * 0.42, D.y + D.h / 2, r.t);
    return { opacity: seen, transform: [{ translateX: x - (FACE * BIG) / 2 }, { translateY: y - (FACE * BIG) / 2 }, { scale: mix(mix(0.8, 1, seen), 1 / BIG, r.t) }] };
  });

  const box = useAnimatedStyle(() => ({ opacity: interpolate(into.get(), [0.45, 0.85], [0, 1], 'clamp') }));

  return (
    <Away.Provider value={{ away, pull }}>
      <View style={{ flex: 1 }} onAccessibilityEscape={away}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.black }, dark]} />
        <Animated.View style={[{ flex: 1, backgroundColor: colors.black }, page]}>
          <On ground={colors.black}>{children}</On>
          {!reduced && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.black }, veil]} />}
          {!reduced && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, edge]}><Frame corner={34} line={alpha(colors.accent, 0.6)} width={2} lit={colors.accent} /></Animated.View>}
        </Animated.View>
        {!reduced && <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: D.x, top: D.y, width: D.w, height: D.h }, steel]}><DockPlate width={D.w} /></Animated.View>}
        {!reduced && <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0 }, head]}><DockFace size={FACE * BIG} box={box} /></Animated.View>}
      </View>
    </Away.Provider>
  );
}
