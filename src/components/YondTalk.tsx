// Yond over a rest: he stands on the right, whole, in the colour of the level, and says one thing under the time; what you can
// answer is under it. Everywhere else he takes the screen (YondPop). What he says is decided elsewhere (domain/yond.ts,
// domain/proverbs.ts, the workout); `useTalk` keeps it up until his word back has been read.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';

import type { Pose, Talk } from '../domain/yond';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';
import { Press, T } from './ui';

const POSE: Record<'male' | 'female', Partial<Record<Pose, number>>> = {
  male: {
    crossed: require('../../assets/yond/crossed.webp'), hips: require('../../assets/yond/hips.webp'), think: require('../../assets/yond/think.webp'), point: require('../../assets/yond/point.webp'),
    calm: require('../../assets/yond/calm.webp'), stop: require('../../assets/yond/stop.webp'), watch: require('../../assets/yond/watch.webp'), double: require('../../assets/yond/double.webp'),
    sit: require('../../assets/yond/sit.webp'), fist: require('../../assets/yond/fist.webp'), shake: require('../../assets/yond/shake.webp'),
  },
  female: {
    crossed: require('../../assets/yond/crossed-f.webp'), hips: require('../../assets/yond/hips-f.webp'), think: require('../../assets/yond/think-f.webp'), point: require('../../assets/yond/point-f.webp'),
    calm: require('../../assets/yond/calm-f.webp'), stop: require('../../assets/yond/stop-f.webp'), watch: require('../../assets/yond/watch-f.webp'), double: require('../../assets/yond/double-f.webp'),
    sit: require('../../assets/yond/sit-f.webp'), fist: require('../../assets/yond/fist-f.webp'), shake: require('../../assets/yond/shake-f.webp'),
  },
};
export const poseOf = (sex: string | null, pose: Pose) => { const p = POSE[sex === 'female' ? 'female' : 'male']; return p[pose] ?? p.calm; };
/** How long his word back stays, in ms. */
const REPLY = 1500;
/** Past this many letters his words go one size down, so they stay beside him. */
export const LONG = 64;
/** Quieter words on a colour. */
const SOFT = 'rgba(255,255,255,0.8)', OVER = 'rgba(255,255,255,0.55)';
const OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** What he is saying now, his word back once it was answered, and what an answer does (-1: sent away). */
export interface Speaking { talk: Talk; back?: string; answer: (i: number) => void }
export function useTalk(talk: Talk | null): Speaking | null {
  const [back, setBack] = useState<{ talk: Talk; reply: string } | null>(null);
  useEffect(() => { if (!back) return; AccessibilityInfo.announceForAccessibility(back.reply); const t = setTimeout(() => setBack(null), REPLY); return () => clearTimeout(t); }, [back]);
  if (back) return { talk: back.talk, back: back.reply, answer: () => setBack(null) };
  return talk && { talk, answer: (i) => { const a = talk.answers?.[i]; if (a?.reply) setBack({ talk, reply: a.reply }); if (a) a.go(); else talk.onClose?.(); } };
}

export function YondBand({ says: { talk, back, answer } }: { says: Speaking }) {
  const sex = useStore((s) => s.profile.sex), reduced = useReducedMotion();
  const closes = !!back || !talk.answers?.length;
  const words = (
    <View style={styles.words}>
      {!!talk.title && !back && <T v="footnote" color={colors.text} style={{ fontWeight: '700' }}>{talk.title}</T>}
      <Animated.View key={back ? 'back' : 'say'} entering={reduced ? undefined : FadeIn.delay(140).duration(240)} style={{ gap: 4 }}>
        <T style={[styles.say, (back ?? talk.say).length > LONG && styles.long]}>{back ?? talk.say}</T>
        {!back && !!talk.more && <T v="footnote" color={SOFT}>{talk.more}</T>}
      </Animated.View>
      {!closes && talk.answers!.map((a, i) => (
        <Press key={a.text} onPress={() => answer(i)} label={a.text} style={styles.answer}>
          <View style={{ width: 5, height: 18, transform: [{ skewX: '-18deg' }], backgroundColor: a.main ? colors.text : OVER }} />
          <T style={[styles.reply, { color: a.main ? colors.text : SOFT }]}>{a.text}</T>
        </Press>
      ))}
    </View>
  );
  return (
    <Animated.View key={talk.id} entering={reduced ? undefined : FadeInDown.duration(280).easing(OUT)} accessibilityLiveRegion="polite" style={styles.band}>
      <Image source={poseOf(sex, talk.pose)} contentFit="contain" style={styles.figure} accessible={false} />
      {closes ? <Press onPress={() => answer(-1)} haptic={false} label={`Yond says: ${back ?? talk.say} Close`}>{words}</Press> : words}
    </Animated.View>
  );
}

/** How large he stands: a square with all of him in it, from his head to his hips. */
const HIM = 184;
const styles = StyleSheet.create({
  band: { minHeight: HIM, justifyContent: 'center', overflow: 'hidden' },
  figure: { position: 'absolute', right: 0, bottom: 0, width: HIM, height: HIM },
  words: { marginRight: HIM + 2, paddingLeft: space.lg, paddingVertical: space.lg, gap: space.sm },
  say: { fontFamily: fonts.title, fontSize: 20, lineHeight: 24, color: colors.text },
  long: { fontSize: 17, lineHeight: 21 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  reply: { fontFamily: fonts.title, fontSize: 17, lineHeight: 22, color: colors.text, flexShrink: 1 },
});
