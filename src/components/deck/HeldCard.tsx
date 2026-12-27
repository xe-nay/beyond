// What a timed set came to, the moment its timer stops: it springs up from the button, a ring sweeping round to the
// seconds done, one lap for the target and a second one, in white, for what is over it. The seconds can still be changed
// (getting up to the phone takes a moment), the effort rated, or the set thrown away and done again. The set is logged and
// the rest runs already, so whatever closes the app here loses nothing.
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { alpha, colors, radius, type } from '../../theme';
import { Icon } from '../Icon';
import { Button, Press, Row, T } from '../ui';
import { NumberPad } from './NumberPad';
import { RirWheel, type Effort } from './RirWheel';
import { stopWheels, Wheel } from './Wheel';
import { MovingBox, sideOf } from '../Panel';

const ACircle = Animated.createAnimatedComponent(Circle);
const OUT = Easing.bezier(0.23, 1, 0.32, 1);
const RING = 132, WIDE = 11, R = (RING - WIDE) / 2, LAP = 2 * Math.PI * R;
/** A second tap on Stop lands here: it is not a tap on Save. */
const CATCH = 450;

export interface Held { id: string; chip: string; name: string; seconds: number; target: number; /** Whether this set is rated. */ rated: boolean }

/** One lap of the ring, `share` of it drawn, once the card is up. */
function Lap({ share, color, still }: { share: number; color: string; still: boolean }) {
  const on = useSharedValue(still ? share : 0);
  useEffect(() => { on.set(still ? share : withDelay(120, withTiming(share, { duration: 620, easing: OUT }))); }, [share, still, on]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: LAP * (1 - on.get()), opacity: on.get() > 0.002 ? 1 : 0 }));
  return <ACircle cx={RING / 2} cy={RING / 2} r={R} stroke={color} strokeWidth={WIDE} fill="none" strokeDasharray={LAP} animatedProps={props} />;
}

/** How high the card stands from the bottom of the screen: the rest over it keeps clear. */
export const HELD_ROOM = 268;

export function HeldCard({ held, items, tint, dim, onSave, onAgain }: {
  held: Held; /** The seconds there are to choose from. */ items: string[]; tint: string;
  /** Nothing else covers the workout behind it. */
  dim: boolean;
  onSave: (seconds: number, effort: Effort) => void; onAgain: () => void;
}) {
  const reduced = useReducedMotion(), insets = useSafeAreaInsets(), { height } = useWindowDimensions();
  const [seconds, setSeconds] = useState(held.seconds);
  const [effort, setEffort] = useState<Effort>({ rir: null });
  const [pad, setPad] = useState<'seconds' | 'rir' | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), CATCH); return () => clearTimeout(t); }, []);
  // Pressed once a wheel still rolling has stopped and handed its value on.
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (saving) onSave(seconds, effort); }, [saving]);

  const up = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (!reduced) up.set(withSpring(1, { duration: 520, dampingRatio: 0.72 })); }, [reduced, up]);
  const rise = useAnimatedStyle(() => ({ opacity: Math.min(1, up.get() * 2), transform: [{ translateY: 150 * (1 - up.get()) }, { scale: 0.7 + 0.3 * up.get() }] }));
  const over = seconds - held.target, wheelH = height < 700 ? 126 : 132;
  const pick = (v: number) => setSeconds(Math.max(0, Math.min(items.length - 1, Math.round(v))));
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 70, justifyContent: 'flex-end' }]} pointerEvents="box-none">
      {dim && <Animated.View entering={reduced ? undefined : FadeIn.duration(180)} exiting={reduced ? undefined : FadeOut.duration(140)} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.62)' }]} />}
      <MovingBox pointerEvents={ready ? 'auto' : 'box-only'} exiting={reduced ? undefined : FadeOut.duration(140)} style={[styles.card, { marginBottom: Math.max(insets.bottom, 12), borderColor: alpha(over >= 0 ? colors.lime : tint, 0.55) }]} moving={rise} accessibilityViewIsModal>
        <Row gap={10}>
          <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${held.chip}, ${held.name}: ${seconds} seconds of ${held.target}`}>
            <Svg width={RING} height={RING} style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}>
              <Circle cx={RING / 2} cy={RING / 2} r={R} stroke={alpha('#FFFFFF', 0.08)} strokeWidth={WIDE} fill="none" />
              <Lap share={Math.min(1, seconds / Math.max(1, held.target))} color={over >= 0 ? colors.lime : tint} still={reduced} />
              <Lap share={Math.min(1, Math.max(0, over) / Math.max(1, held.target))} color={colors.text} still={reduced} />
            </Svg>
            <Text allowFontScaling={false} style={styles.big}>{seconds}</Text>
            <T style={{ ...type.num, fontSize: 12, lineHeight: 15, fontWeight: '600', color: over >= 0 ? colors.lime : colors.dim }}>{over > 0 ? `+${over} s` : over === 0 ? 'on target' : `of ${held.target} s`}</T>
          </View>
          <Wheel label="Seconds done" heading="seconds" items={items} index={seconds} spoken={`${seconds} seconds`} tint={tint} height={wheelH} side={sideOf(0, held.rated ? 2 : 1)} of={held.id} onPick={pick} onHold={() => setPad('seconds')} />
          {held.rated && <RirWheel {...effort} side="right" tint={tint} height={wheelH} of={held.id} onPick={setEffort} onHold={() => setPad('rir')} />}
        </Row>
        <View onTouchStart={stopWheels}><Row gap={8}>
          <Press onPress={onAgain} label="Throw this one away and time it again" side="left" style={styles.square}><Icon name="arrow.counterclockwise" size={19} /></Press>
          <Button side="right" style={{ flex: 1 }} kind="lime" icon="checkmark" title={`Save ${seconds} s`} onPress={() => setSaving(true)} />
        </Row></View>
      </MovingBox>
      {pad && (
        <NumberPad title={held.chip} sub={held.name} start={pad} tint={tint} action={`Save ${seconds} s`}
          fields={[{ key: 'seconds', name: 'seconds', text: String(seconds), on: seconds, quick: [-5, -3, 0, 3, 5].map((d) => Math.max(0, held.seconds + d)).filter((v, i, a) => a.indexOf(v) === i).map((v) => ({ value: v, text: `${v}s` })) }]}
          onSet={(_, v) => pick(v)} onStep={(_, d) => pick(seconds + d)}
          rir={effort.rir} unknown={!!effort.rirUnknown} onRir={held.rated ? (rir, unknown) => setEffort({ rir, rirUnknown: unknown || undefined }) : undefined}
          onDone={() => { setPad(null); setSaving(true); }} onClose={() => setPad(null)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 10, padding: 14, gap: 14, borderRadius: radius.xl, borderWidth: 1, backgroundColor: '#12151A', transformOrigin: 'bottom', shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 26, shadowOffset: { width: 0, height: 10 } },
  big: { ...type.num, color: colors.text, fontSize: 44, lineHeight: 47, fontWeight: '700', letterSpacing: -1.6 },
  square: { width: 54, height: 52, borderRadius: radius.lg, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
});
