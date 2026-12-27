// A word from Yond when a food was logged: what it brought and how far the day is, over the tab bar for a moment. No grade.
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { mealLine, type Line } from '../domain/yond';
import { eatenOn, today, useStore } from '../store';
import { colors, fonts, space } from '../theme';
import { Figure, useStage } from './Figure';
import { Panel } from './Panel';
import { Press, T } from './ui';

const STAYS = 4200, HIM = 96;

/** Belongs last in the Food tab. It waits until the sheet the food was added in is closed. */
export function MealWord() {
  const s = useStore(), focused = useIsFocused(), reduced = useReducedMotion(), { bottom } = useSafeAreaInsets(), pic = useStage('good');
  const protein = eatenOn(s, today()).protein, seen = useRef(protein), [line, setLine] = useState<Line | null>(null);
  const quiet = s.yond?.aDay === 0;
  useEffect(() => {
    if (!focused) return;
    const more = protein - seen.current; seen.current = protein;
    const l = quiet || more <= 0 ? null : mealLine(more, protein, s.targets.protein);
    if (l) setLine(l);
  }, [focused, protein, quiet, s.targets.protein]);
  useEffect(() => { if (!line) return; const t = setTimeout(() => setLine(null), STAYS); return () => clearTimeout(t); }, [line]);
  if (!line) return null;
  const w = HIM * 1.5;
  return (
    <Animated.View key={line.say + line.more} entering={reduced ? undefined : FadeInDown.duration(320).easing(Easing.bezier(0.23, 1, 0.32, 1))} exiting={reduced ? undefined : FadeOut.duration(180)} accessibilityLiveRegion="polite" style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: Math.max(bottom, 12) + 78 }}>
      <Press haptic={false} onPress={() => setLine(null)} label={`Yond says: ${line.say} ${line.more} Close`} style={{ minHeight: 80, justifyContent: 'center', paddingVertical: space.md, paddingRight: space.lg, paddingLeft: HIM + 22 }}>
        <Panel tone="live" side="all" />
        <T style={{ fontFamily: fonts.title, fontSize: 18, lineHeight: 22 }}>{line.say}</T>
        <T v="footnote" color={colors.dim}>{line.more}</T>
        {/* He stands in it, his head over its edge. */}
        <View pointerEvents="none" style={{ position: 'absolute', left: 6, bottom: 1, width: HIM + 6, height: 112, overflow: 'hidden' }}><Figure pic={pic} width={w} style={{ position: 'absolute', left: HIM / 2 - pic.eye[0] * w, top: 2 }} /></View>
      </Press>
    </Animated.View>
  );
}
