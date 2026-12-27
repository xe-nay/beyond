// Yond speaks: he comes out of the dark over the whole screen, his eyes catch fire, he says one thing and you answer. The
// answer acts at once and he is gone; Skip sends him away. Everything he has to say outside a rest is drawn here (over a
// rest: YondTalk). A tab shows him over the tab bar through `popOver`, a full-screen page puts <YondPop> last in itself.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, Keyframe, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { colors, fonts, space } from '../theme';
import { Chrome } from './Chrome';
import { Figure, useStage } from './Figure';
import { RedLight } from './RedLight';
import { sideOf } from './Panel';
import { Button, Press, Row, T } from './ui';
import { LONG, type Speaking } from './YondTalk';

const OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** Out of the dark, a little up. */
const COMES = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: 26 }, { scale: 1.03 }] }, 25: { opacity: 0, transform: [{ translateY: 20 }, { scale: 1.02 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: OUT } });

export function YondPop({ says }: { says: Speaking }) {
  const { talk, back, answer } = says, reduced = useReducedMotion(), insets = useSafeAreaInsets(), { width: W, height: H } = useWindowDimensions();
  const pic = useStage(talk.pose), [text, setText] = useState(260), [why, setWhy] = useState(false);
  // All of him from side to side, standing on what he says; his head never under the clock.
  const h = Math.min((W * pic.h) / pic.w, H * 0.68), w = (h * pic.w) / pic.h;
  const top = Math.max(insets.top + 22, Math.min(H * 0.23, H - text - Math.max(insets.bottom, 16) - h + 96)), left = Math.min(Math.max((W - w) / 2, W * 0.5 - pic.eye[0] * w - 40), (W - w) / 2 + 24);
  const list = talk.answers ?? [], many = list.length > 3, own = list.some((a) => a.closes);
  const come = (i: number) => (reduced ? undefined : FadeInDown.delay(300 + i * 60).duration(380).easing(OUT));
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(140)} exiting={reduced ? undefined : FadeOut.duration(170)} accessibilityViewIsModal onAccessibilityEscape={() => answer(-1)} testID="yond-pop" style={[StyleSheet.absoluteFill, { zIndex: 80, backgroundColor: colors.black, overflow: 'hidden' }]}>
      <RedLight x={left + pic.eye[0] * w} y={top + pic.eye[1] * h} r={Math.min(W, 480) * 0.86} strength={0.42} />
      <Animated.View key={talk.pose} entering={reduced ? undefined : COMES.duration(760)} style={{ position: 'absolute', left, top }}><Figure pic={pic} width={w} ignite /></Animated.View>
      {/* His picture ends in the dark, wherever it ends. */}
      <LinearGradient pointerEvents="none" colors={['transparent', colors.black, colors.black]} locations={[0, 0.8, 1]} style={{ position: 'absolute', left: 0, right: 0, top: top + h - 170, height: 212 }} />
      <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.88)', colors.black]} locations={[0, 0.42, 0.62]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: text + 210 }} />
      <View onLayout={(e) => setText(e.nativeEvent.layout.height)} accessibilityLiveRegion="polite" style={{ position: 'absolute', left: space.xl, right: space.xl, bottom: Math.max(insets.bottom, 16) + 4, gap: 8 }}>
        <Animated.View key={back ?? talk.say} entering={come(0)} style={{ gap: 8 }}>
          {!!talk.title && !back && <T v="footnote" color={colors.hot} style={{ fontWeight: '700' }}>{talk.title}</T>}
          <Chrome header style={(back ?? talk.say).length > LONG ? styles.long : styles.say}>{back ?? talk.say}</Chrome>
          {!back && !!talk.more && <T style={styles.more}>{talk.more}</T>}
          {!back && !!talk.why && (why ? <T v="footnote" color={colors.dim}>{talk.why}</T> : <Press onPress={() => setWhy(true)} hitSlop={12} label="Why" style={{ alignSelf: 'flex-start' }}><T v="label" color={colors.hot} style={{ fontWeight: '700' }}>Why?</T></Press>)}
        </Animated.View>
        {!back && (many ? (
          <Row gap={space.sm} style={{ marginTop: 6 }}>{list.map((a, i) => <Animated.View key={a.text} entering={come(i + 1)} style={{ flex: 1 }}><Button kind="secondary" side={sideOf(i, list.length)} title={a.text} style={{ paddingHorizontal: 4 }} onPress={() => answer(i)} /></Animated.View>)}</Row>
        ) : (
          <View style={{ gap: space.sm, marginTop: 6 }}>
            {(list.length ? list : [{ text: 'Got it', main: true }]).map((a, i) => <Animated.View key={a.text} entering={come(i + 1)}><Button kind={a.main ? 'lime' : 'secondary'} title={a.text} onPress={() => answer(list.length ? i : -1)} /></Animated.View>)}
          </View>
        ))}
      </View>
      {!own && !back && list.length > 0 && <Press onPress={() => answer(-1)} label="Skip" hitSlop={8} style={{ position: 'absolute', right: space.sm, top: insets.top + 2, height: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center' }}><T v="label" style={{ fontWeight: '700', color: '#C6CFD9' }}>Skip</T></Press>}
    </Animated.View>
  );
}

const useOver = create<{ says: Speaking | null }>(() => ({ says: null }));
/** Shows it over the tabs while the screen it comes from is open: always as that screen last drew it, so an answer never acts on old values. */
export function usePopOver(says: Speaking | null, open: boolean) {
  const now = open ? says : null;
  useEffect(() => { if (useOver.getState().says !== now) useOver.setState({ says: now }); });
  useEffect(() => () => useOver.setState({ says: null }), []);
}
/** Over the tabs and their bar. */
export function PopOver() {
  const says = useOver((x) => x.says);
  return says && <YondPop key={says.talk.id} says={says} />;
}

const styles = StyleSheet.create({
  say: { fontFamily: fonts.title, fontSize: 34, lineHeight: 37, letterSpacing: -0.3 },
  long: { fontFamily: fonts.title, fontSize: 27, lineHeight: 31, letterSpacing: -0.2 },
  more: { fontSize: 17, lineHeight: 23, fontWeight: '600', color: '#C6CFD9' },
});
