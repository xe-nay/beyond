// Exercise picture. With a start and a peak frame it loops between them, which reads as a slow
// demonstration of the movement. Every picture is shown in Yond's colours (`Toned`): the pictures themselves
// stay as their authors made them.
import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import type { Exercise } from '../domain/types';
import { colors, radius } from '../theme';
import { Icon } from './Icon';
import { Box } from './Panel';
import { Toned } from './Toned';

export function ExerciseImage({ exercise, style, animate = true, thumb }: { exercise: Exercise; style?: StyleProp<ViewStyle>; animate?: boolean; thumb?: boolean }) {
  const reduced = useReducedMotion();
  const [a, b] = exercise.images;
  const fade = useSharedValue(0);
  const loop = animate && !!b && !reduced && !thumb;

  useEffect(() => {
    if (!loop) return;
    const ease = Easing.bezier(0.77, 0, 0.175, 1);
    fade.set(withRepeat(withSequence(withDelay(700, withTiming(1, { duration: 650, easing: ease })), withDelay(700, withTiming(0, { duration: 650, easing: ease }))), -1));
  }, [loop]);
  const top = useAnimatedStyle(() => ({ opacity: fade.get() }));

  const tone = exercise.src === 'r' ? 'drawing' : 'photo';
  return (
    <Box style={[styles.frame, style]}>
      {a ? (
        <>
          <Toned uri={a} tone={tone} />
          {loop && <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.black }, top]}><Toned uri={b} tone={tone} /></Animated.View>}
        </>
      ) : (
        <View style={styles.placeholder}><Icon name="figure.strengthtraining.traditional" size={thumb ? 20 : 40} color={colors.faint} /></View>
      )}
    </Box>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', borderRadius: radius.md, backgroundColor: colors.black, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  placeholder: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
