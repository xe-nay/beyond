// How a swipe turns a two-sided card (workout card, summary card): any clear swipe, far or fast, goes to the other
// face; a small drag falls back. A light tap when it lands.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export const settle = () => Platform.OS !== 'web' && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

/** The face a swipe ends on (0 front, 1 back), from where the turn stood when it began. */
export function faceAfter(from: number, e: { translationX: number; velocityX: number }) {
  'worklet';
  const face = from > 0.5 ? 1 : 0;
  return Math.abs(e.translationX) > 40 || Math.abs(e.velocityX) > 500 ? 1 - face : face;
}
