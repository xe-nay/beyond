import { machineKm, settingsText, usesGps } from '../src/domain/machines';
import { useScreenOn } from '../src/keepAwake';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RunButton, SessionLine } from '../src/components/CardioVisuals';
import { Level, PHASE, useGone } from '../src/components/Level';
import { Lightning } from '../src/components/Lightning';
import { Icon } from '../src/components/Icon';
import { Button, Press, Row, Stepper, T } from '../src/components/ui';
import { elapsed, formatClock, pause, phaseTitle, position, resume, skip, timeline, totalSeconds } from '../src/domain/intervals';
import { cueWords, formatPace, formatPaceRange, paceVerdict, rollingPace, tracksDistance } from '../src/domain/track';
import { gps, pauseGps, startGps, stopGps } from '../src/gps';
import { awake, buzz, cancelEnd, prepareAudio, scheduleEnd, stopCue } from '../src/sound';
import { Pull, Tuck, useAway } from '../src/components/Tuck';
import { leave } from '../src/nav';
import { useStore } from '../src/store';
import { colors, space, type } from '../src/theme';

export default function CardioRun() {
  const router = useRouter();
  return <Tuck onAway={() => leave(router)}><Run /></Tuck>;
}

function Run() {
  const away = useAway();
  useScreenOn('cardio-run');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const run = useStore((s) => s.cardioRun);
  const [, tick] = useState(0);
  const [done, setDone] = useState<null | { minutes: number }>(null);
  const [km, setKm] = useState(0);
  const [tracked, setTracked] = useState(false);
  const [estimated, setEstimated] = useState(false);
  const [gpsMode, setGpsMode] = useState<'background' | 'foreground' | 'off'>('off');
  const synced = useRef(0);
  const [rpe, setRpe] = useState(6);
  const [hr, setHr] = useState(0);
  const tickRef = useRef<number | null>(null);

  const phases = run ? timeline(run.plan) : [];
  const t = run ? elapsed({ banked: run.banked, resumedAt: run.resumedAt }) : 0;
  const pos = position(phases, t);
  const total = run ? totalSeconds(run.plan) : 0;
  const outdoor = !!run && usesGps(run.plan);
  const live = gps();
  const livePace = outdoor ? rollingPace(live.samples, Date.now()) : null;

  // GPS follows the run, not this screen: it keeps going when the screen is closed and stops at the end.
  useEffect(() => {
    if (run && outdoor && !done) startGps(run.plan.activity, run.gpsMeters ?? 0).then(setGpsMode);
  }, [run?.id]);
  useEffect(() => pauseGps(!run || run.resumedAt === null), [run?.resumedAt]);

  const end = () => {
    const m = gps().meters;
    if (m > 0) { setKm(Math.round(m / 10) / 100); setTracked(true); } else {
      // Indoors: a treadmill's distance follows from the speeds set, to adjust against its console.
      const est = machineKm(phases, t);
      if (est) { setKm(Math.round(est * 100) / 100); setEstimated(true); }
    }
    stopGps();
    cancelEnd();
    setDone({ minutes: Math.round(t / 60) });
  };

  useEffect(() => {
    prepareAudio();
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, []);

  // The beeps and the voice come from src/cardioCoach.ts, which keeps going with the screen locked.
  // Here: a tap of the haptic engine on each countdown second, and the end of the run.
  useEffect(() => {
    if (!run || run.resumedAt === null || done) return;
    const lead = run.plan.countdown;
    if (pos.phase && lead > 0 && pos.remaining <= lead) {
      const w = Math.ceil(pos.remaining);
      if (tickRef.current !== w) { tickRef.current = w; buzz('tick'); }
    }
    if (!pos.phase) end();

    // Keeps the distance in the saved run every few seconds, in case the app is closed mid-run.
    if (outdoor && Date.now() - synced.current > 5000) {
      synced.current = Date.now();
      const r = useStore.getState().cardioRun;
      if (r && r.id === run.id && Math.round(r.gpsMeters ?? 0) !== Math.round(live.meters)) useStore.getState().set({ cardioRun: { ...r, gpsMeters: live.meters } });
    }
  });

  // Backstop for a locked phone: a notification when the current phase ends. Not with background GPS:
  // the app keeps running then and beeps itself, so a notification would only add noise.
  useEffect(() => {
    if (!run || run.resumedAt === null || !pos.phase || gpsMode === 'background' || awake()) return void cancelEnd();
    const next = phases[pos.index + 1];
    scheduleEnd(Date.now() + pos.remaining * 1000, phaseTitle(run.plan, next), [cueWords(next?.cue), settingsText(next?.settings)].filter(Boolean).join(' · ') || run.plan.activity, run.plan.countdown, next ? 'phase' : 'end');
  }, [pos.index, run?.resumedAt, gpsMode]);

  const gone = useGone(pos.index, pos.phase?.seconds ?? 1, pos.remaining, !!run?.resumedAt);
  if (!run) return <View style={{ flex: 1, backgroundColor: colors.black }} />;
  const set = (patch: Partial<NonNullable<typeof run>>) => useStore.getState().set({ cardioRun: { ...run, ...patch } });
  const paused = run.resumedAt === null;
  const kind = pos.phase?.kind ?? 'cooldown';
  const final = pos.phase && run.plan.countdown > 0 && pos.remaining <= run.plan.countdown;

  const finish = (save: boolean) => {
    stopCue();
    cancelEnd();
    stopGps();
    const s = useStore.getState();
    if (save) s.saveCardio({ id: run.id, date: run.date, activity: run.plan.activity, minutes: Math.max(1, Math.round(t / 60)), distanceKm: km || null, rpe, avgHr: hr || null, plan: run.plan, completed: true, notes: '' });
    s.set({ cardioRun: null });
    leave(router);
  };

  if (done) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.black, padding: space.xl, paddingTop: insets.top + space.xxl, gap: space.xl }}>
        <Animated.View entering={reduced ? undefined : FadeIn.duration(250)} style={{ gap: space.xl }}>
          <Icon name="checkmark.circle.fill" size={54} color={colors.lime} />
          <T v="largeTitle">{run.plan.activity} done</T>
          <T v="title" color={colors.dim} style={type.num}>{formatClock(t)}</T>
          <View style={{ gap: space.sm }}>
            <Row><Stepper label="Distance km" value={km} onChange={setKm} step={0.1} max={300} format={(v) => v.toFixed(2)} big /></Row>
            {tracked && <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>Measured by GPS · adjust if needed</T>}
            {estimated && <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>From the treadmill speeds · adjust to its console</T>}
            {!tracked && !estimated && !usesGps(run.plan) && <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>Optional: the distance the machine shows</T>}
          </View>
          <Row>
            <Stepper label="Effort (RPE)" value={rpe} onChange={setRpe} min={1} max={10} />
            {/* From a watch or chest strap, when one was worn; the first step lands on a typical value. */}
            <Stepper label="Avg heart rate" value={hr} onChange={(v) => setHr(hr === 0 && v > 0 ? 130 : v < 40 ? 0 : v)} step={1} max={230} format={(x) => (x ? `${x}` : '—')} />
          </Row>
          <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>Average heart rate (bpm) from a watch or chest strap, if you wore one: it makes the calories more accurate. Leave it at — otherwise.</T>
          <Button kind="lime" icon="checkmark" title="Save" onPress={() => finish(true)} />
          <Press onPress={() => Alert.alert('Discard this session?', "It won't be saved. This can't be undone.", [
            { text: 'Keep', style: 'cancel' },
            { text: 'Discard session', style: 'destructive', onPress: () => finish(false) },
          ])}><T v="label" color={colors.red} style={{ textAlign: 'center' }}>Discard</T></Press>
        </Animated.View>
      </View>
    );
  }

  const next = phases[pos.index + 1];
  const look = PHASE[kind];
  const verdict = livePace && pos.phase?.pace ? paceVerdict(livePace, pos.phase.pace) : 'on';
  const title = pos.phase?.step ? phaseTitle(run.plan, pos.phase) : `${look.label}${pos.phase?.round && run.plan.rounds > 1 ? `  ${pos.phase.round}/${run.plan.rounds}` : ''}`;
  const togglePause = () => {
    stopCue();
    set(paused ? resume({ banked: run.banked, resumedAt: null }) : pause({ banked: run.banked, resumedAt: run.resumedAt }));
  };
  const cue = cueWords(pos.phase?.cue), settings = settingsText(pos.phase?.settings), pace = outdoor && pos.phase?.pace ? formatPaceRange(pos.phase.pace, run.plan.paceUnit ?? 'km') : '';
  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      <Level gone={gone} color={look.a} strike={final && !paused && pos.remaining <= 5 ? Math.ceil(pos.remaining) : null} />
      <Pull style={{ flex: 1, paddingTop: insets.top + space.sm, paddingHorizontal: space.lg }}>
        <Row style={{ height: 40, justifyContent: 'space-between' }}>
          <Press onPress={away} label="Minimize" hitSlop={8} style={{ width: 72, height: 40, justifyContent: 'center' }}><Icon name="chevron.down" size={18} /></Press>
          <T v="headline">{run.plan.activity}</T>
          <T color={SOFT} style={{ ...type.num, width: 72, textAlign: 'right', fontSize: 15 }}>{formatClock(t)}</T>
        </Row>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Digits value={formatClock(pos.remaining)} final={!!final} second={Math.ceil(pos.remaining)} width={width} dim={paused} />
          <T v="title3" numberOfLines={1}>{paused ? 'Paused' : title}</T>
          {/* What to keep to in this phase: how it should feel, the pace outside, the settings on a machine; its line is always kept, so nothing moves from phase to phase. */}
          <T v="headline" style={{ marginTop: space.lg, textAlign: 'center' }}>{cue || (pace ? '' : ' ')}{cue && pace ? ' · ' : ''}{!!pace && verdict !== 'on' && <T v="headline">{verdict === 'slow' ? 'Faster, ' : 'Slower, '}</T>}{!!pace && <T v="headline" color={colors.text} style={type.num}>{pace}</T>}</T>
          {!!settings && <T v="headline" style={{ ...type.num, marginTop: space.sm, textAlign: 'center' }}>{settings}</T>}
          {outdoor && (
            <Row gap={space.xxl} style={{ marginTop: space.xxl }}>
              <Metric value={(live.meters / 1000).toFixed(2)} unit="km" />
              <Metric value={formatPace(livePace)} unit="/km" />
              {gpsMode === 'off' && <T v="footnote" color={SOFT}>GPS off</T>}
            </Row>
          )}
        </View>

        <View style={{ gap: space.sm, marginBottom: space.xl }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <T v="footnote" color={SOFT}>{next ? 'Next' : 'Last phase'}</T>
              {next && <T v="headline" numberOfLines={2} style={type.num}>{next.step ? phaseTitle(run.plan, next) : PHASE[next.kind].label} {formatClock(next.seconds)}{[settingsText(next.settings), next.pace && outdoor ? formatPaceRange(next.pace, run.plan.paceUnit ?? 'km') : cueWords(next.cue)].filter(Boolean).map((x) => ` · ${x}`).join('')}</T>}
            </View>
            <T color={SOFT} style={{ ...type.num, fontSize: 15 }}>{formatClock(Math.max(0, total - t))} left</T>
          </Row>
          <SessionLine phases={phases} index={pos.index} />
        </View>
      </Pull>

      {/* Not pulled: a finger that slides while it holds Stop is still holding Stop. */}
      <View style={{ paddingHorizontal: space.lg, paddingBottom: insets.bottom + space.sm }}>
        <Row gap={space.sm}>
          <RunButton side="left" flex={1} hold label="End session" onPress={end}><Icon name="stop.fill" size={20} /></RunButton>
          <RunButton side="middle" flex={2} tone="chrome" label={paused ? 'Resume' : 'Pause'} onPress={togglePause}><Icon name={paused ? 'play.fill' : 'pause.fill'} size={30} color={colors.black} /></RunButton>
          <RunButton side="right" flex={1} label="Skip to next step" onPress={() => { stopCue(); set(skip({ banked: run.banked, resumedAt: run.resumedAt }, phases)); }}><Icon name="forward.fill" size={20} /></RunButton>
        </Row>
        <T v="footnote" color={SOFT} style={{ marginTop: space.sm }}>Hold stop to end</T>
      </View>
      {/* Time to work. */}
      {kind === 'work' && pos.index > 0 && !paused && pos.phase!.seconds - pos.remaining < 1.2 && <Lightning key={pos.index} />}
    </View>
  );
}

/** Quieter words on the colour of the phase. */
const SOFT = 'rgba(255,255,255,0.75)';

function Metric({ value, unit }: { value: string; unit: string }) {
  return (
    <Row gap={4} style={{ alignItems: 'baseline' }}>
      <T v="title" style={type.num}>{value}</T>
      <T v="footnote" color={SOFT}>{unit}</T>
    </Row>
  );
}

/** The time left in the phase, the largest thing there is; in the final countdown each second pops. */
function Digits({ value, final, second, width, dim }: { value: string; final: boolean; second: number; width: number; dim: boolean }) {
  const reduced = useReducedMotion(), size = Math.min(152, (width - 40) / (value.length * 0.58));
  const pop = useSharedValue(1);
  useEffect(() => {
    if (final && !reduced) pop.set(withSequence(withTiming(1.08, { duration: 90 }), withSpring(1, { duration: 450, dampingRatio: 0.6 })));
  }, [second, final]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <Animated.Text allowFontScaling={false} numberOfLines={1} style={[type.hero, { fontSize: size, lineHeight: size * 1.12, letterSpacing: size * -0.03, opacity: dim ? 0.45 : 1, color: colors.text } as any, st]}>{value}</Animated.Text>
  );
}
