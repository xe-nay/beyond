// Yond talking: he stands on the right of a black band, whole, and says one thing; under it is what you can answer, as in a
// conversation, not as buttons in a box. An answer acts at once; he
// says a word back and goes. Everything he says in the app is a `Talk` drawn here; what he says is decided elsewhere
// (domain/yond.ts, domain/proverbs.ts, the workout).
import { Image } from 'expo-image';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInRight, useReducedMotion } from 'react-native-reanimated';

import type { Pose, Talk } from '../domain/yond';
import { useStore } from '../store';
import { colors, fonts, space, type } from '../theme';
import { Icon } from './Icon';
import { Press, Row, T } from './ui';

const POSE: Record<'male' | 'female', Record<Pose, number>> = {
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
export const poseOf = (sex: string | null, pose: Pose) => POSE[sex === 'female' ? 'female' : 'male'][pose];
/** How long his word back stays, in ms. */
const REPLY = 1700;
/** Quieter words on a colour. */
const SOFT = 'rgba(255,255,255,0.8)', OVER = 'rgba(255,255,255,0.55)';
const OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** What he says, kept up until his word back has been read; null when he has nothing to say. */
export function useTalk(talk: Talk | null, /** It stands on a colour (the level of a rest), not on its own black band. */ over = false): ReactNode {
  const [back, setBack] = useState<{ talk: Talk; you: string; reply: string } | null>(null);
  useEffect(() => { if (!back) return; const t = setTimeout(() => setBack(null), REPLY); return () => clearTimeout(t); }, [back]);
  if (back) return <YondTalk key={back.talk.id} talk={back.talk} back={back} over={over} onAnswer={() => setBack(null)} />;
  return talk && <YondTalk key={talk.id} talk={talk} over={over} onAnswer={(i) => { const a = talk.answers?.[i]; if (a?.reply) setBack({ talk, you: a.text, reply: a.reply }); if (a) a.go(); else talk.onClose?.(); }} />;
}

/** The blade before an answer. */
const Blade = ({ color }: { color: string }) => <View style={{ width: 5, height: 18, transform: [{ skewX: '-18deg' }], backgroundColor: color }} />;

/** What you can answer with: a line each, or in one line when they are many and short; amounts stand large, what is on now and then what he means. */
function Answers({ talk, over, onAnswer }: { talk: Talk; over: boolean; onAnswer: (i: number) => void }) {
  const list = talk.answers!, main = over ? colors.text : colors.accent, quiet = over ? OVER : colors.steel;
  if (talk.amounts) return (
    <Row gap={space.md}>
      {list.map((a, i) => (
        <Fragment key={a.text}>
          {i > 0 && <Icon name="chevron.right" size={14} color={quiet} />}
          <Press onPress={() => onAnswer(i)} label={a.main ? `Load ${a.text}` : `Stay at ${a.text}`} hitSlop={8} style={styles.amount}>
            <T numberOfLines={1} style={[styles.number, { color: a.main ? colors.text : quiet }]}>{a.text.replace(/ (kg|lb).*/, '')}<T style={[styles.unit, { color: a.main ? colors.text : quiet }]}>{a.main ? a.text.match(/ (kg|lb).*/)?.[0] : ''}</T></T>
            <View style={{ height: 3, alignSelf: 'stretch', transform: [{ skewX: '-30deg' }], backgroundColor: a.main ? main : over ? OVER : colors.surface3 }} />
          </Press>
        </Fragment>
      ))}
    </Row>
  );
  const many = list.length > 3;
  return (
    <View style={many ? styles.many : undefined}>
      {list.map((a, i) => (
        <Press key={a.text} onPress={() => onAnswer(i)} label={a.text} style={[styles.answer, many && { minWidth: 44 }]}>
          <Blade color={a.main ? main : quiet} />
          <T style={[styles.reply, { color: a.main ? colors.text : over ? SOFT : colors.dim }]}>{a.text}</T>
        </Press>
      ))}
    </View>
  );
}

function YondTalk({ talk, over, back, onAnswer }: { talk: Talk; over: boolean; back?: { you: string; reply: string }; /** The answer's place, or -1: closed. */ onAnswer: (i: number) => void }) {
  const sex = useStore((s) => s.profile.sex), reduced = useReducedMotion();
  const [why, setWhy] = useState(false);
  const soft = over ? SOFT : colors.dim, hot = over ? colors.text : colors.accent;
  const closes = !!back || !talk.answers?.length;
  const words = (
    <View style={styles.words}>
      {!!talk.title && !back && <T v="footnote" color={over ? colors.text : colors.hot} style={{ fontWeight: '700' }}>{talk.title}</T>}
      {back && <Animated.View entering={reduced ? undefined : FadeInRight.duration(220).easing(OUT)}><Row gap={10}><Blade color={hot} /><T style={styles.reply}>{back.you}</T></Row></Animated.View>}
      <Animated.View key={back ? 'back' : 'say'} entering={reduced ? undefined : FadeIn.delay(back ? 260 : 140).duration(240)} style={{ gap: 4 }}>
        <T style={styles.say}>{back ? back.reply : talk.say}</T>
        {!back && !!talk.more && <T v="footnote" color={soft}>{talk.more}</T>}
        {!back && !!talk.why && (why ? <T v="footnote" color={soft}>{talk.why}</T> : <Press onPress={() => setWhy(true)} hitSlop={10} label="Why" style={{ alignSelf: 'flex-start' }}><T v="footnote" color={over ? colors.text : colors.cyan} style={{ fontWeight: '700' }}>Why?</T></Press>)}
      </Animated.View>
      {!closes && <Answers talk={talk} over={over} onAnswer={onAnswer} />}
    </View>
  );
  return (
    <Animated.View entering={reduced ? undefined : FadeInDown.duration(280).easing(OUT)} accessibilityLiveRegion="polite" style={[styles.band, over && { backgroundColor: 'transparent' }]}>
      <Image source={poseOf(sex, talk.pose)} contentFit="contain" style={styles.figure} accessible={false} />
      {closes ? <Press onPress={() => onAnswer(-1)} haptic={false} label={`Yond says: ${back ? back.reply : talk.say} Close`}>{words}</Press> : words}
    </Animated.View>
  );
}

/** How large he stands: a square with all of him in it, from his head to his hips. */
const HIM = 184;
const styles = StyleSheet.create({
  band: { minHeight: HIM, justifyContent: 'center', overflow: 'hidden', backgroundColor: '#07080A' },
  figure: { position: 'absolute', right: 0, bottom: 0, width: HIM, height: HIM },
  words: { marginRight: HIM + 2, paddingLeft: space.lg, paddingVertical: space.lg, gap: space.sm },
  say: { fontFamily: fonts.title, fontSize: 20, lineHeight: 24, color: colors.text },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  many: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md },
  reply: { fontFamily: fonts.title, fontSize: 17, lineHeight: 22, color: colors.text, flexShrink: 1 },
  amount: { gap: 4, minHeight: 48, justifyContent: 'center' },
  number: { ...type.num, fontSize: 30, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6 },
  unit: { ...type.num, fontSize: 15, fontWeight: '600', letterSpacing: 0 },
});
