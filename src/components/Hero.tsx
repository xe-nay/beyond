// The top of a tab, from edge to edge: him, coming out of his own red light, and what the screen is about in chrome beside him.
// Tapped, he answers (`onAsk`). The status bar is over it: nothing else stands there.
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Pose } from '../domain/yond';
import { colors, fonts, space } from '../theme';
import { Bell } from './Bell';
import { Chrome } from './Chrome';
import { Figure, useStage } from './Figure';
import { RedLight } from './RedLight';
import { Press, T } from './ui';

/** How tall he is, and where his eyes stand across the screen: arms up or something in his hands need more room around him. */
const TALL: Partial<Record<Pose, number>> = { bar: 262, flexside: 274, flex: 300, shake: 268 }, EYES: Partial<Record<Pose, number>> = { shake: 0.74 };

export function Hero({ title, over, pose, height = 196, onAsk, bell = true, children }: { title: string; /** A quiet line above it. */ over?: string; pose: Pose; height?: number; onAsk?: () => void; bell?: boolean; children?: ReactNode }) {
  const { top } = useSafeAreaInsets(), { width: W } = useWindowDimensions(), pic = useStage(pose);
  const h = TALL[pose] ?? 344, w = (h * pic.w) / pic.h, all = top + height, eyes = W * (EYES[pose] ?? 0.79);
  const figure = <Figure pic={pic} width={w} still={!useIsFocused()} style={{ position: 'absolute', left: eyes - pic.eye[0] * w, top: top + 6 }} />;
  return (
    <View style={{ height: all, marginTop: -space.lg, marginHorizontal: -space.lg, overflow: 'hidden' }}>
      <RedLight x={eyes} y={top + 6 + pic.eye[1] * h} r={W * 0.56} strength={0.5} />
      {figure}
      <LinearGradient pointerEvents="none" colors={['transparent', colors.black]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 104 }} />
      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.82)', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: W * 0.62 }} />
      {onAsk && <Press onPress={onAsk} label="Ask Yond" style={{ position: 'absolute', left: W * 0.5, right: 0, top, bottom: 0 }}><View /></Press>}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: space.lg, bottom: space.sm, width: W * 0.56, gap: 6 }}>
        {over && <T v="footnote" color={colors.dim} numberOfLines={1} style={{ fontWeight: '600' }}>{over}</T>}
        <Chrome header numberOfLines={2} style={[styles.title, title.length > 16 && { fontSize: 28, lineHeight: 30 }]}>{title}</Chrome>
        {children}
      </View>
      {bell && <View style={{ position: 'absolute', left: space.md, top: top + 2 }}><Bell /></View>}
    </View>
  );
}
const styles = StyleSheet.create({ title: { fontFamily: fonts.title, fontSize: 38, lineHeight: 40, letterSpacing: -0.4 } });
