// Floating steel tab bar, icons only, Yond's head for the first. A lit plate moves to the active tab like a drop of liquid:
// the leading edge springs ahead, the trailing edge follows more slowly, so it stretches in flight
// and settles back into shape when it lands.
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha, colors } from '../theme';
import { Icon, type IconName } from './Icon';
import { Panel, sideOf } from './Panel';
import { YondHead } from './YondHead';
import { BAR_H, BAR_SIDE, barBottom, DOCK_H } from './dockPlace';
import { useLiveSession, WorkoutDock } from './WorkoutDock';

const ICONS: Record<string, IconName> = {
  today: 'sun.max.fill', train: 'dumbbell.fill', food: 'fork.knife', progress: 'chart.xyaxis.line', profile: 'person.crop.circle',
};
const LABELS: Record<string, string> = { today: 'Today', train: 'Train', food: 'Food', progress: 'Progress', profile: 'Profile' };

function Item({ name, focused, onPress, onLongPress }: { name: string; focused: boolean; onPress: () => void; onLongPress: () => void }) {
  const reduced = useReducedMotion();
  const pop = useSharedValue(1);
  useEffect(() => {
    if (focused && !reduced) pop.set(withSequence(withTiming(0.86, { duration: 90 }), withSpring(1, { duration: 420, dampingRatio: 0.45 })));
  }, [focused]);
  const icon = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }, { translateY: focused ? -1 : 0 }] }));
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={styles.item} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={LABELS[name]}>
      <Animated.View style={icon}>
        {name === 'today' ? <YondHead size={29} on={focused} /> : <Icon name={ICONS[name] ?? 'circle'} size={24} color={focused ? colors.text : colors.dim} weight={focused ? 'bold' : 'medium'} />}
      </Animated.View>
    </Pressable>
  );
}

export function LiquidTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0), { width: screen } = useWindowDimensions(), { active } = useLiveSession();
  const routes = state.routes.filter((r) => ICONS[r.name]);
  const index = Math.max(0, routes.findIndex((r) => r.key === state.routes[state.index].key));
  const PAD = 4;
  const slot = Math.max(0, width - PAD * 2) / Math.max(1, routes.length);

  // The lit plate slides under the new tab.
  const x = useSharedValue(-1);
  useEffect(() => {
    if (!slot) return;
    const to = PAD + slot * index + 4;
    x.set(x.get() < 0 || reduced ? to : withSpring(to, { duration: 380, dampingRatio: 0.86 }));
  }, [index, slot, reduced, x]);
  const lensStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  const body = (
    <View style={styles.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {/* With a session on, the bar has two floors: the session above, the tabs under it. */}
      <Panel corner={16} side={active ? 'bottom' : 'all'} />
      {slot > 0 && <Animated.View style={[styles.lens, { width: slot - 8 }, lensStyle]}><Panel tone="live" corner={9} side={sideOf(index, routes.length)} /></Animated.View>}
      {routes.map((route) => {
        const focused = route.key === state.routes[state.index].key;
        return (
          <Item
            key={route.key}
            name={route.name}
            focused={focused}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                navigation.navigate(route.name, route.params);
              }
            }}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
          />
        );
      })}
    </View>
  );

  const low = barBottom(insets.bottom), tall = low + BAR_H + (active ? DOCK_H : 0);
  return (
    <>
      {/* What scrolls by goes dark before it reaches the bar, so nothing shows beside it. */}
      <LinearGradient pointerEvents="none" colors={['transparent', alpha(colors.black, 0.86), colors.black]} locations={[0, 0.5, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: tall + 44 }} />
      <View pointerEvents="box-none" style={[styles.wrap, { bottom: low }]}>
        <WorkoutDock width={screen - BAR_SIDE * 2} />
        <View style={styles.bar}>{body}</View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: BAR_SIDE, right: BAR_SIDE },
  bar: { height: BAR_H },
  row: { flex: 1, flexDirection: 'row', paddingHorizontal: 4 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lens: { position: 'absolute', left: 0, top: 6, bottom: 6 },
});
