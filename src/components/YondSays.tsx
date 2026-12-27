// Yond with one line to keep, over the rest (domain/proverbs.ts): he stands in the corner of a live panel, cut off by it.
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, SlideInLeft, useReducedMotion } from 'react-native-reanimated';

import type { About, Proverb } from '../domain/proverbs';
import { useStore } from '../store';
import { colors, fonts } from '../theme';
import { Panel } from './Panel';
import { Press, T } from './ui';

const POSE = {
  male: { life: require('../../assets/yond/crossed.webp'), love: require('../../assets/yond/hips.webp'), decision: require('../../assets/yond/think.webp') },
  female: { life: require('../../assets/yond/crossed-f.webp'), love: require('../../assets/yond/hips-f.webp'), decision: require('../../assets/yond/think-f.webp') },
} as const satisfies Record<'male' | 'female', Record<About, number>>;
const TITLE: Record<About, string> = { life: 'On life', love: 'On love', decision: 'On choosing' };

/** Tap it away; it leaves with the rest anyway. */
export function YondSays({ proverb: p, onClose }: { proverb: Proverb; onClose: () => void }) {
  const sex = useStore((s) => s.profile.sex) === 'female' ? 'female' : 'male', reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(260)} style={styles.card}>
      <Press onPress={onClose} label={`Yond says: ${p.text} Close`} style={{ flex: 1 }}>
        <Panel tone="live" corner={22} />
        <View style={styles.window}>
          <Animated.View entering={reduced ? undefined : SlideInLeft.duration(420).easing(Easing.bezier(0.23, 1, 0.32, 1))} style={StyleSheet.absoluteFill}>
            <Image source={POSE[sex][p.about]} contentFit="cover" contentPosition="top" style={StyleSheet.absoluteFill} accessible={false} />
          </Animated.View>
        </View>
        <View style={styles.words}>
          <T v="caption" color={colors.hot}>{TITLE[p.about]}</T>
          <T style={styles.line}>{p.text}</T>
        </View>
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, height: 176 },
  window: { position: 'absolute', left: 6, top: -34, bottom: 1, width: 156, overflow: 'hidden' },
  words: { flex: 1, marginLeft: 152, paddingRight: 18, justifyContent: 'center', gap: 8 },
  line: { fontFamily: fonts.title, fontSize: 21, lineHeight: 26, color: colors.text },
});
