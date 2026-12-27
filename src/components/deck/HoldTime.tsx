// A timed set as it runs: its seconds rolling on the card, and the one button that starts and stops it, filling up to the
// target on the way. Both follow `useHoldClock` on the UI thread.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { formatClock } from '../../domain/intervals';
import { colors, type, radius } from '../../theme';
import { Icon } from '../Icon';
import { Press, T } from '../ui';
import type { HoldClock } from './holdClock';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** How tall the rolling seconds are. */
export const ROLL = 60;
/** What each figure counts, from the right: seconds, tens, minutes, tens of minutes, hours. */
const PLACES = [[1, 10], [10, 6], [60, 10], [600, 6], [3600, 10]] as const;

function Digit({ clock, place, color, still }: { clock: HoldClock; place: number; color: string; still: boolean }) {
  const [unit, wraps] = PLACES[place], seconds = clock.seconds;
  const y = useSharedValue(0);
  useAnimatedReaction(() => Math.floor(seconds.get() / unit) % wraps, (n, was) => {
    if (n !== was) y.set(still || was === null ? -n * ROLL : withTiming(-n * ROLL, { duration: 300, easing: OUT }));
  });
  const s = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <View style={{ height: ROLL, width: 36, overflow: 'hidden' }}>
      <Animated.View style={s}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <T key={d} style={[styles.digit, { color }]}>{d}</T>)}</Animated.View>
    </View>
  );
}

/** The seconds so far, each figure turning to its next as on a counter. `now`: the same in whole seconds, for VoiceOver and for how many figures there are. */
export function RollingTime({ clock, now }: { clock: HoldClock; now: number }) {
  const reduced = useReducedMotion();
  const text = formatClock(now), color = now >= clock.target ? colors.lime : colors.text;
  const figures = [...text].reverse();
  return (
    <View style={{ flexDirection: 'row' }} accessible accessibilityRole="timer" accessibilityLabel={text}>
      {[...text].map((c, i) => {
        const back = text.length - 1 - i;
        return c === ':' ? <T key={`c${back}`} style={[styles.digit, { color, width: 16 }]}>:</T>
          : <Digit key={back} clock={clock} place={figures.slice(0, back).filter((x) => x !== ':').length} color={color} still={reduced} />;
      })}
    </View>
  );
}

/** Start, then Stop: the same button, its colour running to the right until the target is reached. */
export function HoldButton({ clock, running, onPress }: { clock: HoldClock; running: boolean; onPress: () => void }) {
  const [w, setW] = useState(0);
  const { seconds, target } = clock;
  const off = (s: number) => { 'worklet'; return -w * (1 - Math.min(1, s / Math.max(1, target))); };
  const over = useAnimatedStyle(() => ({ transform: [{ translateX: off(seconds.get()) }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ translateX: -off(seconds.get()) }] }));
  const face = (ink: string) => <View style={[styles.face, { width: w || '100%' }]}><Icon name={running ? 'stop.fill' : 'play.fill'} size={18} color={ink} /><T v="headline" color={ink}>{running ? 'Stop' : 'Start'}</T></View>;
  return (
    <Press onPress={onPress} label={running ? 'Stop' : 'Start'} style={[styles.button, { backgroundColor: running ? colors.surface2 : colors.cyan }]}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={StyleSheet.absoluteFill} pointerEvents="none">
        {face(running ? colors.text : colors.black)}
        {running && w > 0 && (
          <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.fill, { width: w }, over]}>
            <Animated.View style={back}>{face(colors.black)}</Animated.View>
          </Animated.View>
        )}
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  digit: { ...type.num, fontSize: 58, lineHeight: ROLL, height: ROLL, fontWeight: '700', letterSpacing: -1.5, textAlign: 'center' },
  button: { flex: 1, height: 52, borderRadius: radius.md, overflow: 'hidden' },
  face: { height: 52, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, height: 52, overflow: 'hidden', backgroundColor: colors.lime },
});
