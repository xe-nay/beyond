// The live cardio screen's parts: the session as one line, the same on the card of a planned one, and the row of buttons with
// hold-to-end. The timer itself is the level (Level).
import * as Haptics from 'expo-haptics';
import { type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { PhaseKind } from '../domain/intervals';
import { alpha } from '../theme';
import { Panel, type Side, type Tone } from './Panel';
import { PHASE } from './Level';

/** The whole session as one line, cut at every phase, each as long as it lasts. In the colours of the phases; while it runs (`index`) what is done is steel and what is to come is dim. */
export function SessionLine({ phases, index, height = 4 }: { phases: { kind: PhaseKind; seconds: number }[]; index?: number; height?: number }) {
  const color = (k: PhaseKind, i: number) => (index === undefined ? PHASE[k].a : i === index ? PHASE[k].a : i < index ? '#8E99A5' : alpha(PHASE[k].a, 0.4));
  return (
    <View style={[{ flexDirection: 'row', gap: phases.length > 40 ? 1 : 3, height }, index !== undefined && { height: height + 6, padding: 4, backgroundColor: 'rgba(0,0,0,0.6)' }]} accessible={false} importantForAccessibility="no-hide-descendants">
      {phases.map((x, i) => <View key={i} style={{ flexGrow: x.seconds, flexBasis: 0, backgroundColor: color(x.kind, i) }} />)}
    </View>
  );
}

/** A button of the row under the clock. `hold`: kept down for 0.8 s it confirms, red rising in it; with VoiceOver a double tap is deliberate enough. */
export function RunButton({ side, flex, tone = 'quiet', hold, onPress, label, children }: { side: Side; flex: number; tone?: Tone; hold?: boolean; onPress: () => void; label: string; children: ReactNode }) {
  const s = useSharedValue(1), fill = useSharedValue(0);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  // The red rises as a window over a red button that stands still: it has the button's own shape at every height, on any colour under it.
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: TALL_ROW * (1 - fill.get()) }] }));
  const stays = useAnimatedStyle(() => ({ transform: [{ translateY: TALL_ROW * (fill.get() - 1) }] }));
  const done = () => {
    if (Platform.OS !== 'web') (hold ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => {});
    onPress();
  };
  return (
    <Pressable style={{ flex }} accessibilityRole="button" accessibilityLabel={label} onAccessibilityTap={done} onPress={hold ? undefined : done}
      onPressIn={() => {
        s.set(withTiming(0.97, { duration: 110 }));
        if (hold) fill.set(withTiming(1, { duration: 800, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (whole) => { 'worklet'; if (whole) scheduleOnRN(done); }));
      }}
      onPressOut={() => {
        s.set(withSpring(1, { duration: 380, dampingRatio: 1 }));
        if (hold) { cancelAnimation(fill); fill.set(withTiming(0, { duration: 200 })); }
      }}>
      <Animated.View style={[{ height: TALL_ROW, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, st]}>
        <Panel tone={tone} side={side} corner={18} />
        {hold && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, rise]}><Animated.View style={[StyleSheet.absoluteFill, stays]}><Panel tone="red" side={side} corner={18} /></Animated.View></Animated.View>}
        {children}
      </Animated.View>
    </Pressable>
  );
}
/** How tall that row is. */
const TALL_ROW = 72;
