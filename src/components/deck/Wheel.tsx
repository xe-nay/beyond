// A wheel of values, as a combination lock's: it scrolls with the phone's own momentum and stops on a value,
// with a click and a tick of vibration at each one. Tap a value above or below to go to it; hold the wheel to type instead. Only the
// values in sight are drawn. VoiceOver swipes up and down on it, and types on a double tap.
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { touch } from '../../sound';
import { nowMs } from '../../store';
import { alpha, colors, fonts } from '../../theme';
import { Press, T, tap } from '../ui';

const STEP = 36;
/** A click and a tick of vibration. In a fast spin values pass quicker than either can be felt: one each `NOTCH` ms. */
const NOTCH = 60;
let felt = 0;
const notch = () => { const now = nowMs(); if (now - felt < NOTCH) return; felt = now; touch('click'); tap(); };
/** Values drawn on each side of the middle: two are in sight, the rest are ready for a fast spin. They are
 *  drawn anew once the wheel has gone `REDRAW` of them. */
const AHEAD = 9, REDRAW = 3;
/** The least time between two values handed on while the wheel turns, in ms, so a fast spin never waits for the screen. */
const HAND = 140;

/** Stops every wheel still rolling on the value it shows, so a button pressed then acts on what is seen. */
export const stopWheels = () => rolling.forEach((stop) => stop());
const rolling = new Set<() => void>();

export interface WheelProps {
  label: string; heading: string; items: string[]; index: number; tint: string; height: number;
  /** What VoiceOver reads for the value now. */
  spoken?: string;
  /** The value it is on while a finger turns the wheel. `fast`: others were passed since the last one told. */
  onTurn: (i: number, fast: boolean) => void;
  /** Stopped on a value, or a value picked. */
  onPick: (i: number) => void;
  onHold: () => void;
  /** The heading as a button (left or right side). */
  onHeading?: () => void;
  flex?: number;
  /** What the wheel belongs to (this set): when it changes, a wheel still turning lets go. */
  of: string;
}

const Value = memo(function Value({ i, text, y, mid }: { i: number; text: string; y: SharedValue<number>; mid: number }) {
  const at = useAnimatedStyle(() => {
    const d = i - y.get() / STEP;
    const a = Math.max(-1.55, Math.min(1.55, d * 0.506));
    const c = Math.cos(a);
    return { opacity: Math.abs(d) > 1.95 ? 0 : c * c * c * c, transform: [{ translateY: Math.sin(a) * 72 - d * STEP }, { scaleY: Math.max(0.05, c) }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.value, { top: mid + i * STEP }, at]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.text, { fontSize: text.length > 5 ? 19 : text.length > 4 ? 22 : 26 }]}>{text}</Text>
    </Animated.View>
  );
});

export function Wheel({ label, heading, items, index, tint, height, spoken, onTurn, onPick, onHold, onHeading, flex = 1, of }: WheelProps) {
  const scroll = useRef<Animated.ScrollView>(null);
  const reduced = useReducedMotion();
  const y = useSharedValue(index * STEP);
  const seen = useSharedValue(index);
  const [near, setNear] = useState(index);
  // Turned by a finger (until it stops), and the value it is on then.
  const turning = useRef(false);
  // The finger is still on it.
  const held = useRef(false);
  const on = useRef(index);
  // Until when a scroll is the wheel's own, not a finger's (a browser does not say which it is).
  const own = useRef(0);
  const stop = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The value last handed on, when, and the one waiting its turn.
  const told = useRef({ i: index, at: 0 });
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawn = useRef(index);
  const mid = (height - STEP) / 2;
  const last = items.length - 1;
  const clamp = (i: number) => Math.max(0, Math.min(last, i));

  const still = () => {
    if (stop.current) { clearTimeout(stop.current); stop.current = null; }
    if (wait.current) { clearTimeout(wait.current); wait.current = null; }
  };
  const draw = (i: number) => { drawn.current = i; setNear(i); };
  const tell = () => {
    wait.current = null;
    const i = on.current, fast = Math.abs(i - told.current.i) > 1;
    if (i === told.current.i) return;
    told.current = { i, at: nowMs() };
    onTurn(i, fast);
    // Counted from when the screen has shown it, however long that took.
    requestAnimationFrame(() => { told.current.at = nowMs(); });
  };
  const hand = () => {
    if (wait.current) return;
    const due = told.current.at + HAND - nowMs();
    if (due <= 0) tell(); else wait.current = setTimeout(tell, due);
  };
  const settle = () => {
    still();
    if (!turning.current) return;
    turning.current = false;
    told.current.i = on.current;
    onPick(clamp(on.current));
  };
  useEffect(() => {
    const now = () => {
      if (!turning.current) return;
      if (held.current) { still(); tell(); return; }
      own.current = nowMs() + 600;
      scroll.current?.scrollTo({ y: on.current * STEP, animated: false });
      settle();
    };
    rolling.add(now);
    return () => { rolling.delete(now); };
  });
  const passed = (i: number) => {
    if (Math.abs(i - drawn.current) >= REDRAW) draw(i);
    if (Platform.OS === 'web' && nowMs() > own.current) turning.current = true;
    if (!turning.current) return;
    const v = clamp(i);
    if (v !== on.current) { on.current = v; notch(); hand(); }
    if (Platform.OS === 'web') {
      // A browser has no end of momentum: still for a moment is stopped.
      if (stop.current) clearTimeout(stop.current);
      stop.current = setTimeout(() => { own.current = nowMs() + 600; scroll.current?.scrollTo({ y: on.current * STEP, animated: true }); settle(); }, 160);
    }
  };
  const onScroll = useAnimatedScrollHandler((e) => {
    y.set(e.contentOffset.y);
    const i = Math.round(e.contentOffset.y / STEP);
    if (i !== seen.get()) { seen.set(i); scheduleOnRN(passed, i); }
  });

  // Set from elsewhere (the next set, a suggestion, typed): the wheel turns to it.
  const first = useRef(true);
  const was = useRef(of);
  useEffect(() => {
    if (was.current !== of) { was.current = of; turning.current = false; still(); }
    if (turning.current) return;
    on.current = told.current.i = index;
    own.current = nowMs() + 600;
    scroll.current?.scrollTo({ y: index * STEP, animated: !first.current && !reduced });
    if (first.current || reduced) { y.set(index * STEP); draw(index); }
    first.current = false;
  }, [index, items.length, of]);
  useEffect(() => still, []);

  const go = (i: number) => {
    const v = clamp(i);
    if (v === index) return;
    notch();
    onPick(v);
  };
  const from = Math.max(0, near - AHEAD), to = Math.min(last, near + AHEAD);
  return (
    <View style={[styles.wheel, { flex, height }]}
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: spoken ?? items[index] ?? '' }} accessibilityHint="Double tap to type"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate', label: 'Type' }]}
      onAccessibilityAction={(e) => { const a = e.nativeEvent.actionName; if (a === 'activate') onHold(); else go(index + (a === 'increment' ? 1 : -1)); }}>
      <View pointerEvents="none" style={[styles.window, { top: height / 2 - 23, backgroundColor: alpha(tint, 0.12), borderColor: alpha(tint, 0.7) }]} />
      <Animated.ScrollView ref={scroll} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
        snapToInterval={STEP} decelerationRate={0.985} contentOffset={{ x: 0, y: index * STEP }} scrollsToTop={false} nestedScrollEnabled
        onScrollBeginDrag={() => { still(); turning.current = held.current = true; }}
        onScrollEndDrag={(e) => {
          held.current = false;
          if (Platform.OS === 'web') return;
          if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) settle();
          // Let go moving, but already on its stop: no momentum follows to end the turn.
          else stop.current = setTimeout(settle, 200);
        }}
        onMomentumScrollBegin={() => { if (stop.current) { clearTimeout(stop.current); stop.current = null; } }}
        onMomentumScrollEnd={settle}>
        <Pressable onPress={(e) => go(Math.floor((e.nativeEvent.locationY - mid) / STEP))} onLongPress={onHold} delayLongPress={380} style={{ height: mid * 2 + STEP * items.length }}>
          {items.slice(from, to + 1).map((text, j) => <Value key={(from + j) % (2 * AHEAD + 1)} i={from + j} text={text} y={y} mid={mid} />)}
        </Pressable>
      </Animated.ScrollView>
      <View style={styles.head} pointerEvents={onHeading ? 'box-none' : 'none'}>
        {onHeading ? <Press onPress={onHeading} hitSlop={8} label={`${heading}: change side`}><T style={[styles.heading, { color: colors.cyan }]}>{heading} ⇄</T></Press> : <Text allowFontScaling={false} numberOfLines={1} style={styles.heading}>{heading}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#101318', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairlineStrong },
  window: { position: 'absolute', left: 7, right: 7, height: 46, borderRadius: 13, borderWidth: 1.5 },
  value: { position: 'absolute', left: 0, right: 0, height: STEP, alignItems: 'center', justifyContent: 'center' },
  text: { color: colors.text, fontWeight: '700', letterSpacing: -0.6, fontFamily: fonts.rounded, fontVariant: ['tabular-nums'] },
  head: { position: 'absolute', left: 0, right: 0, top: 5, alignItems: 'center' },
  heading: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.faint, fontFamily: fonts.text },
});
