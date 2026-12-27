import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../src/components/Icon';
import { SummaryCard } from '../src/components/SummaryCard';
import { Button, Press, Row, T } from '../src/components/ui';
import { YondPop } from '../src/components/YondPop';
import { useTalk } from '../src/components/YondTalk';
import { exercise } from '../src/catalog';
import { personalRecords } from '../src/domain/calc';
import { formatWeight } from '../src/domain/plates';
import { painIn, recordLine, talkOf } from '../src/domain/yond';
import { useStore } from '../src/store';
import { colors, radius, space } from '../src/theme';

const RPE_LABEL = ['', 'Very easy', 'Easy', 'Easy', 'Moderate', 'Moderate', 'Hard', 'Hard', 'Very hard', 'Very hard', 'Max'];

export default function Finish() {
  const router = useRouter();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const s = useStore();
  const session = s.sessions.find((x) => x.id === s.activeSession);
  const [rpe, setRpe] = useState<number | null>(7);
  // Frozen on open, so the card doesn't change while the sheet is up.
  const [finishedAt] = useState(() => new Date().toISOString());
  const prs = useMemo(() => (session && !painIn(session).length ? personalRecords(s.sessions, { ...session, finishedAt }) : []), [session?.id]);
  const [heard, setHeard] = useState(false), unit = s.profile.unit;
  const line = heard ? null : recordLine(prs, (p) => `${exercise(p.exerciseId)?.name ?? 'That lift'}: ${p.kind === 'e1rm' ? `about ${formatWeight(p.value, unit)} ${unit} for one` : `${formatWeight(p.kg, unit)} ${unit} × ${p.reps}`}.`);
  const yond = useTalk(line && talkOf(line, () => setHeard(true)));
  if (!session) return null;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/workout'));
  const cardWidth = Math.min(width - space.xl * 2, 380);

  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl, gap: space.lg, alignItems: 'center' }}>
      {/* Back into the workout, nothing saved or lost: first on the screen, where a way back is looked for. */}
      <Press onPress={back} hitSlop={8} label="Back to the workout" style={{ alignSelf: 'flex-start', height: 44, paddingLeft: 12, paddingRight: 16, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface2 }}>
        <Icon name="chevron.left" size={15} color={colors.cyan} />
        <T v="headline" color={colors.cyan}>Back to workout</T>
      </Press>
      <Animated.View entering={reduced ? undefined : FadeInDown.duration(380).springify().dampingRatio(0.8)}>
        <SummaryCard session={{ ...session, finishedAt }} prs={prs} unit={s.profile.unit} width={cardWidth} />
      </Animated.View>
      <Animated.View entering={reduced ? undefined : FadeIn.delay(450).duration(300)}>
        <Row gap={6}><Icon name="arrow.left.arrow.right" size={12} color={colors.faint} /><T v="label" color={colors.faint}>Swipe the card to turn it</T></Row>
      </Animated.View>

      <View style={{ gap: space.sm, alignSelf: 'stretch' }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="caption" color={colors.faint}>How hard was it?</T>
          <T v="caption" color={colors.cyan}>{rpe ? `${rpe} · ${RPE_LABEL[rpe]}` : 'Skip'}</T>
        </Row>
        <Row gap={4}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
            <Press key={v} onPress={() => setRpe(rpe === v ? null : v)} style={{ flex: 1, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: rpe !== null && v <= rpe ? (v >= 9 ? colors.amber : colors.cyan) : colors.surface2 }}>
              <T v="label" color={rpe !== null && v <= rpe ? colors.black : colors.dim} style={{ fontWeight: '700' }}>{v}</T>
            </Press>
          ))}
        </Row>
      </View>

      <Button style={{ alignSelf: 'stretch' }} kind="lime" title="Save workout" icon="checkmark" onPress={() => {
        s.finishSession(session.id, rpe);
        router.dismissAll();
      }} />
      <Row style={{ justifyContent: 'center' }} gap={space.xl}>
        {/* Discarding cannot be undone, so it asks first. */}
        <Press onPress={() => Alert.alert('Discard this workout?', session.source === 'import'
          ? `The ${session.sets.length ? 'sets you logged are' : 'session is'} removed; the workout stays planned.`
          : `The ${session.sets.length} set${session.sets.length === 1 ? '' : 's'} you logged will be deleted. This can't be undone.`, [
          { text: 'Keep', style: 'cancel' },
          { text: 'Discard workout', style: 'destructive', onPress: () => { s.discardSession(session.id); router.dismissAll(); } },
        ])}><T v="label" color={colors.red}>Discard</T></Press>
      </Row>
    </ScrollView>
    {yond && <YondPop key={yond.talk.id} says={yond} />}
    </View>
  );
}
