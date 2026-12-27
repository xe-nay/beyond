// A panel from the bottom, inside the workout screen itself (the clock and the rest stay behind it): drag it
// down or tap outside to close. And the plain button list the options use.
import { useEffect, type ReactNode } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { colors, radius, space } from '../../theme';
import { Icon } from '../Icon';
import { Press, Row, T } from '../ui';
import { On, SheetBack } from '../Panel';

const GROUND = '#0C0E12';

export function Sheet({ title, sub, onClose, children, scroll = true, footer, tall }: {
  title: string; sub?: string; onClose: () => void; children: ReactNode; /** False when the content scrolls by itself. */ scroll?: boolean; footer?: ReactNode;
  /** Full height from the start (typing, long lists). */
  tall?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const y = useSharedValue(reduced ? 0 : height);
  const max = height - insets.top - 24;
  useEffect(() => { y.set(reduced ? 0 : withTiming(0, { duration: 380, easing: Easing.bezier(0.32, 0.72, 0, 1) })); }, [reduced, y]);
  const close = () => {
    if (reduced) return onClose();
    y.set(withTiming(height, { duration: 240, easing: Easing.bezier(0.32, 0.72, 0, 1) }, (ok) => { if (ok) scheduleOnRN(onClose); }));
  };
  const drag = Gesture.Pan().activeOffsetY([-8, 8])
    .onUpdate((e) => y.set(e.translationY > 0 ? e.translationY : e.translationY * 0.12))
    .onEnd((e) => { if (e.translationY > 120 || e.velocityY > 800) scheduleOnRN(close); else y.set(withSpring(0, { duration: 320, dampingRatio: 0.9, velocity: e.velocityY })); });
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const dim = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, y.get() / (height * 0.6))) }));
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 50 }]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.62)' }, dim]}><Pressable style={{ flex: 1 }} onPress={close} accessibilityRole="button" accessibilityLabel="Close" /></Animated.View>
      <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={[styles.sheet, { maxHeight: max, paddingBottom: Math.max(insets.bottom, space.lg) }, tall && { flexShrink: 1, height: max }, panel]}>
          <SheetBack fill={GROUND} line={colors.hairlineStrong} />
          <On ground={GROUND}>
          <GestureDetector gesture={drag}>
            <View style={{ paddingHorizontal: space.lg, paddingTop: 10, paddingBottom: space.md }}>
              <View style={styles.grab} />
              <Row style={{ alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="title" numberOfLines={2}>{title}</T>
                  {!!sub && <T v="footnote" color={colors.dim}>{sub}</T>}
                </View>
                <Press onPress={close} label="Done" hitSlop={10} style={styles.x}><Icon name="xmark" size={13} color={colors.dim} /></Press>
              </Row>
            </View>
          </GestureDetector>
          {scroll ? <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.lg }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView> : children}
          {footer && <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>{footer}</View>}
          </On>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { overflow: 'hidden' },
  grab: { alignSelf: 'center', width: 38, height: 5, borderRadius: 1, backgroundColor: colors.surface3, marginBottom: 12 },
  x: { width: 32, height: 32, borderRadius: radius.lg, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
});
