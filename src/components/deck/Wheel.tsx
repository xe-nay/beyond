// A wheel of values, as a combination lock's: it scrolls with the phone's own momentum and stops on a value,
// with a click and a tick of vibration at each one. While it rolls nothing else on the screen changes, and nothing
// is told: the value is handed on once it stops. Tap a value above or below to go to it; hold the wheel to type
// instead. Only the values near the one in sight are drawn. VoiceOver swipes up and down on it, and types on a double tap.
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { touch } from '../../sound';
import { nowMs } from '../../store';
import { alpha, colors, fonts, radius } from '../../theme';
import { Box, Frame, type Side } from '../Panel';
import { Press, T, tap } from '../ui';

const STEP = 36;
/** A click and a tick of vibration. In a fast spin values pass quicker than either can be felt: one each `NOTCH` ms. */
const NOTCH = 60;
let felt = 0;
const notch = () => { const now = nowMs(); if (now - felt < NOTCH) return; felt = now; touch('click'); tap(); };
/** Values drawn on each side of the middle: one is in sight, the rest are ready for a hard swipe. They are
 *  drawn anew once the wheel has gone `REDRAW` of them. */
const AHEAD = 18, REDRAW = 5;
/** A roll that has passed no value for this long, in ms, has stopped, whether or not iOS said so. */
const LOST = 900;

/** Stops every wheel still rolling on the value it shows, so a button pressed then acts on what is seen. */
export const stopWheels = () => rolling.forEach((stop) => stop());
const rolling = new Set<() => void>();

export interface WheelProps {
  label: string; heading: string; items: string[]; index: number; tint: string; height: number;
  /** What VoiceOver reads for the value now. */
  spoken?: string;
  /** Stopped on a value, or a value picked. */
  onPick: (i: number) => void;
  onHold: () => void;
  /** The heading as a button (left or right side). */
  onHeading?: () => void;
  flex?: number;
  /** Where it stands among the wheels. */
  side?: Side;
  /** What the set asks for, under the values; `met`: the value in sight is in it. */
  goal?: { text: string; met: boolean };
  /** What the wheel belongs to (this set): when it changes, a wheel still turning lets go. */
  of: string;
}

const Value = memo(function Value({ text, top, low }: { text: string; top: number; low: boolean }) {
  return (
    <View pointerEvents="none" style={[styles.value, { top }]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.text, { fontSize: (text.length > 5 ? 19 : text.length > 4 ? 22 : 26) - (low ? 4 : 0) }]}>{text}</Text>
    </View>
  );
});

export function Wheel({ label, heading, items, index, tint, height, spoken, onPick, onHold, onHeading, flex = 1, side, goal, of }: WheelProps) {
  const scroll = useRef<Animated.ScrollView>(null);
  const reduced = useReducedMotion();
  const y = useSharedValue(index * STEP);
  const seen = useSharedValue(index);
  const [near, setNear] = useState(index);
  // Where it stands at first. Only then: iOS puts the wheel back to a changed `contentOffset` in the middle of a roll.
  const [start] = useState({ x: 0, y: index * STEP });
  // Turned by a finger (until it stops), and the value it is on then.
  const turning = useRef(false);
  // The finger is still on it.
  const held = useRef(false);
  const on = useRef(index);
  // The value given to it, and whether a finger holds it off that one (its set was logged or left under the finger).
  const given = useRef(index), astray = useRef(false);
  // Until when a scroll is the wheel's own, not a finger's (a browser does not say which it is).
  const own = useRef(0);
  const stop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawn = useRef(index);
  const mid = (height - STEP) / 2;
  // On a small iPhone the value above is close under the heading.
  const low = height < 140;
  const last = items.length - 1;
  const clamp = (i: number) => Math.max(0, Math.min(last, i));

  // The last one given: a timer set before the screen was drawn anew must not hand on over newer numbers.
  const pick = useRef(onPick);

  const still = () => { if (stop.current) { clearTimeout(stop.current); stop.current = null; } };
  const settleIn = (ms: number) => { still(); stop.current = setTimeout(() => settle(), ms); };
  const draw = (i: number) => { drawn.current = i; setNear(i); };
  /** The end of a turn: the value nearest to where the wheel is, and the wheel exactly on it. */
  const settle = (at = y.get()) => {
    still();
    if (held.current) return;
    if (astray.current && !turning.current) { own.current = nowMs() + 600; scroll.current?.scrollTo({ y: given.current * STEP, animated: !reduced }); }
    astray.current = false;
    if (!turning.current) return;
    turning.current = false;
    const v = on.current = clamp(Math.round(at / STEP));
    if (v !== drawn.current) draw(v);
    if (Math.abs(at - v * STEP) > 0.5) { own.current = nowMs() + 600; scroll.current?.scrollTo({ y: v * STEP, animated: !reduced }); }
    pick.current(v);
  };
  useEffect(() => {
    pick.current = onPick;
    const now = () => {
      if (!turning.current) return;
      // Under a finger it goes on turning; the value it is on counts already.
      if (held.current) { pick.current(on.current); return; }
      const v = clamp(Math.round(y.get() / STEP));
      own.current = nowMs() + 600;
      scroll.current?.scrollTo({ y: v * STEP, animated: false });
      settle(v * STEP);
    };
    rolling.add(now);
    return () => { rolling.delete(now); };
  });
  const passed = (i: number) => {
    if (Math.abs(i - drawn.current) >= REDRAW) draw(clamp(i));
    if (Platform.OS === 'web' && nowMs() > own.current) turning.current = true;
    if (!turning.current) return;
    const v = clamp(i);
    if (v !== on.current) { on.current = v; notch(); }
    // A browser has no end of momentum: still for a moment is stopped.
    if (Platform.OS === 'web') settleIn(160);
    else if (!held.current) settleIn(LOST);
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
    if (was.current !== of) { was.current = of; turning.current = false; astray.current = held.current; still(); }
    given.current = index;
    if (turning.current) return;
    on.current = index;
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
    <Box style={[styles.wheel, { flex, height }]}
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: spoken ?? items[index] ?? '' }} accessibilityHint="Double tap to type"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate', label: 'Type' }]}
      onAccessibilityAction={(e) => { const a = e.nativeEvent.actionName; if (a === 'activate') onHold(); else go(index + (a === 'increment' ? 1 : -1)); }}>
      <Box side="middle" pointerEvents="none" style={[styles.window, { top: height / 2 - 23, backgroundColor: alpha(tint, 0.12), borderColor: alpha(tint, 0.7) }]} />
      <Animated.ScrollView ref={scroll} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
        snapToInterval={STEP} decelerationRate={0.985} contentOffset={start} scrollsToTop={false} nestedScrollEnabled
        onScrollBeginDrag={() => { still(); turning.current = held.current = true; }}
        // Let go: it rolls on (the next event says so), or it was already on its stop and nothing more comes.
        onScrollEndDrag={() => { held.current = false; if (Platform.OS !== 'web') settleIn(200); }}
        onMomentumScrollBegin={() => { if (turning.current) settleIn(LOST); }}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}>
        <Pressable onPress={(e) => go(Math.floor((e.nativeEvent.locationY - mid) / STEP))} onLongPress={onHold} delayLongPress={380} style={{ height: mid * 2 + STEP * items.length }}>
          {items.slice(from, to + 1).map((text, j) => <Value key={from + j} text={text} top={mid + (from + j) * STEP} low={low} />)}
        </Pressable>
      </Animated.ScrollView>
      {/* The values above and below the window are in its shade: the wheel itself is only scrolled, never drawn anew. */}
      <LinearGradient pointerEvents="none" colors={SHADE} locations={[0, 0.27, 0.52, 1]} style={[styles.shade, { top: 0, height: height / 2 - 23 }]} />
      <LinearGradient pointerEvents="none" colors={SHADE} locations={[0, 0.27, 0.52, 1]} start={{ x: 0.5, y: 1 }} end={{ x: 0.5, y: 0 }} style={[styles.shade, { bottom: 0, height: height / 2 - 23 }]} />
      <Frame corner={16} side={side} line={colors.hairlineStrong} lit="rgba(233,239,245,0.55)" />
      <View style={[styles.head, low && { top: 1 }]} pointerEvents={onHeading ? 'box-none' : 'none'}>
        {onHeading ? <Press onPress={onHeading} hitSlop={8} label={`${heading}: change side`}><T style={[styles.heading, { color: colors.cyan }]}>{heading} ⇄</T></Press> : <Text allowFontScaling={false} numberOfLines={1} style={styles.heading}>{heading}</Text>}
      </View>
      {goal && <Text allowFontScaling={false} numberOfLines={1} style={[styles.goal, low && { bottom: 1 }, goal.met && { color: colors.text }]}>{goal.text}</Text>}
    </Box>
  );
}

const SHADE = ['#0D0F13', '#0D0F13', 'rgba(13,15,19,0.5)', 'rgba(13,15,19,0.42)'] as const;
const styles = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0 },
  wheel: { overflow: 'hidden', backgroundColor: '#0D0F13' },
  window: { position: 'absolute', left: 7, right: 7, height: 46, borderRadius: radius.sm, borderWidth: 1.5 },
  value: { position: 'absolute', left: 0, right: 0, height: STEP, alignItems: 'center', justifyContent: 'center' },
  text: { color: colors.text, fontWeight: '700', letterSpacing: -0.6, fontFamily: fonts.rounded, fontVariant: ['tabular-nums'] },
  head: { position: 'absolute', left: 0, right: 0, top: 5, alignItems: 'center' },
  goal: { position: 'absolute', left: 0, right: 0, bottom: 5, textAlign: 'center', fontSize: 12, lineHeight: 15, fontWeight: '700', color: colors.cyan, fontFamily: fonts.rounded, pointerEvents: 'none' },
  heading: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.faint, fontFamily: fonts.text },
});
