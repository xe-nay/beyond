// Yond large, as he was rendered: his body, and over it the light of his eyes, which ignites when he appears and breathes after.
// The caller says how wide or how tall; how he is framed on a screen is decided by who shows him (YondPop, Hero).
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import type { Pose } from '../domain/yond';
import { useStore } from '../store';
import { STAGE } from './yondStage';

export interface StagePic { body: number; eyes: number; w: number; h: number; /** Where his eyes are, as a share of the picture. */ eye: readonly [number, number] }
/** She has no picture of these three. */
const HERS = { flexside: 'side', back: 'tower' } as const;
function stageOf(sex: string | null, pose: Pose): StagePic {
  const all = STAGE as unknown as Record<string, Record<string, StagePic>>;
  return sex === 'female' ? all.female[HERS[pose as keyof typeof HERS] ?? pose] : all.male[pose];
}
export const useStage = (pose: Pose) => stageOf(useStore((s) => s.profile.sex), pose);

export function Figure({ pic, width, ignite, still, style }: { pic: StagePic; width: number; /** Out of sight: nothing moves. */ still?: boolean; /** He appears now: his eyes catch fire, flicker, and stay. */ ignite?: boolean; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion(), lit = useSharedValue(ignite && !reduced ? 0 : 1);
  useEffect(() => {
    if (reduced || still) return lit.set(1);
    const t = (v: number, duration: number) => withTiming(v, { duration }), breath = withRepeat(withTiming(0.62, { duration: 1700, easing: Easing.inOut(Easing.sin) }), -1, true);
    lit.set(ignite ? withDelay(260, withSequence(t(1, 70), t(0.1, 60), t(1, 90), t(0.4, 70), t(1, 200), breath)) : breath);
  }, [ignite, reduced, still, lit]);
  const eyes = useAnimatedStyle(() => ({ opacity: lit.get() }));
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width, height: (width * pic.h) / pic.w }, style]}>
      <Image source={pic.body} contentFit="fill" style={StyleSheet.absoluteFill} accessible={false} />
      <Animated.View style={[StyleSheet.absoluteFill, eyes]}><Image source={pic.eyes} contentFit="fill" style={StyleSheet.absoluteFill} accessible={false} /></Animated.View>
    </View>
  );
}
