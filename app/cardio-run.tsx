import { machineKm, settingsText, usesGps } from '../src/domain/machines';
import { useScreenOn } from '../src/keepAwake';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Ambient, Glass, GlassButton, HoldButton, PHASE, PhaseRings, RoundDots, Skyline } from '../src/components/CardioVisuals';
import { ACTIVITY_ICON } from '../src/components/CardioPlanCard';
import { Icon } from '../src/components/Icon';
import { Button, Press, Row, Stepper, T } from '../src/components/ui';
import { elapsed, formatClock, pause, phaseTitle, position, progressDots, resume, skip, timeline, totalSeconds } from '../src/domain/intervals';
import { cueWords, formatPace, formatPaceRange, paceVerdict, rollingPace, tracksDistance } from '../src/domain/track';
import { gps, pauseGps, startGps, stopGps } from '../src/gps';
import { awake, buzz, cancelEnd, prepareAudio, scheduleEnd, stopCue } from '../src/sound';
import { useStore } from '../src/store';
import { colors, space, type } from '../src/theme';

export default function CardioRun() {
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
    router.back();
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
  const dots = progressDots(run.plan, phases, pos.index);
  const title = pos.phase?.step ? phaseTitle(run.plan, pos.phase) : `${look.label}${pos.phase?.round && run.plan.rounds > 1 ? `  ${pos.phase.round}/${run.plan.rounds}` : ''}`;
  const ringSize = Math.min(width - space.xl * 2, 320);
  const togglePause = () => {
    stopCue();
    set(paused ? resume({ banked: run.banked, resumedAt: null }) : pause({ banked: run.banked, resumedAt: run.resumedAt }));
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      <Ambient kind={kind} pulseKey={pos.index} />
      <View style={{ flex: 1, paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.lg, paddingHorizontal: space.xl }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <GlassButton size={38} label="Minimize" onPress={() => router.back()}><Icon name="chevron.down" size={15} /></GlassButton>
          <Row gap={6}>
            <Icon name={ACTIVITY_ICON[run.plan.activity] ?? 'figure.run'} size={15} color={look.a} />
            <T v="headline">{run.plan.activity}</T>
          </Row>
          <Glass round style={{ paddingHorizontal: 12, height: 38, justifyContent: 'center' }}>
            <T v="footnote" color={colors.dim} style={type.num}>{formatClock(t)}</T>
          </Glass>
        </Row>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl }}>
          <PhaseRings
            size={ringSize} kind={kind} phaseKey={pos.index * 2 + (paused ? 1 : 0)} running={!paused}
            phaseLeft={pos.remaining} phaseSeconds={pos.phase?.seconds ?? 1} sessionLeft={Math.max(0, total - t)} sessionSeconds={total}>
            <Animated.View key={pos.index} entering={reduced ? undefined : FadeInDown.duration(320).springify().dampingRatio(0.8)} style={{ alignItems: 'center' }}>
              <T v="caption" color={look.a} style={{ letterSpacing: 1.5 }} numberOfLines={1}>{title}</T>
              <Digits value={formatClock(pos.remaining)} final={!!final} second={Math.ceil(pos.remaining)} />
              {paused && <T v="footnote" color={colors.dim}>Paused</T>}
            </Animated.View>
          </PhaseRings>

          {(!!cueWords(pos.phase?.cue) || (!!pos.phase?.pace && outdoor)) && (
            <Glass round style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, height: 44 }}>
              <Icon name="gauge.with.dots.needle.67percent" size={16} color={look.a} />
              {!!cueWords(pos.phase?.cue) && <T v="headline">{cueWords(pos.phase?.cue)}</T>}
              {!!pos.phase?.pace && outdoor && <T v="headline" color={verdict === 'slow' ? colors.amber : verdict === 'fast' ? colors.cyan : look.a} style={type.num}>{formatPaceRange(pos.phase.pace, run.plan.paceUnit ?? 'km')}</T>}
            </Glass>
          )}
          {/* On a machine, what to set it to for this phase. */}
          {!!settingsText(pos.phase?.settings) && (
            <Glass round style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, height: 44 }}>
              <Icon name="slider.horizontal.3" size={16} color={look.a} />
              <T v="headline" style={type.num}>{settingsText(pos.phase?.settings)}</T>
            </Glass>
          )}
          {outdoor && (
            <Row gap={space.lg}>
              <Metric value={(live.meters / 1000).toFixed(2)} unit="km" />
              <Metric value={formatPace(livePace)} unit="/km" />
              {gpsMode === 'off' && <T v="footnote" color={colors.faint}>GPS off</T>}
            </Row>
          )}
          <RoundDots rounds={dots.count} current={dots.current} done={dots.done} tint={look.a} />
        </View>

        <View style={{ marginBottom: space.md }}><Skyline phases={phases} height={34} at={total ? Math.min(1, t / total) : 0} /></View>
        <Glass style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingLeft: space.lg, marginBottom: space.lg }}>
          <View style={{ width: 6, alignSelf: 'stretch', transform: [{ skewX: '-10deg' }], backgroundColor: next ? PHASE[next.kind].a : colors.lime }} />
          <View style={{ width: 24, alignItems: 'center' }}>
            <Icon name={next ? 'forward.fill' : 'checkmark'} size={14} color={next ? PHASE[next.kind].a : colors.lime} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="footnote" color={colors.dim} numberOfLines={1}>{next ? `Up next · ${next.step ? phaseTitle(run.plan, next) : PHASE[next.kind].label} · ${formatClock(next.seconds)}${cueWords(next.cue) ? ` · ${cueWords(next.cue)}` : ''}` : 'Last phase'}</T>
            {/* On a machine the settings get the line to themselves: they are what to change next. */}
            <T v="headline" numberOfLines={2} style={type.num}>{next ? (settingsText(next.settings) || (next.pace && outdoor ? formatPaceRange(next.pace, run.plan.paceUnit ?? 'km') : cueWords(next.cue) || PHASE[next.kind].label)) : 'Finish strong'}</T>
          </View>
          <T v="footnote" color={colors.faint} style={type.num}>{formatClock(Math.max(0, total - t))} left</T>
        </Glass>

        <Row style={{ justifyContent: 'space-between', paddingHorizontal: space.lg }}>
          <HoldButton size={64} label="End session" onConfirm={end}><Icon name="stop.fill" size={18} color={colors.red} /></HoldButton>
          <GlassButton size={92} tone={kind === 'work' || kind === 'warmup' ? 'red' : 'chrome'} label={paused ? 'Resume' : 'Pause'} onPress={togglePause}><Icon name={paused ? 'play.fill' : 'pause.fill'} size={32} color={kind === 'work' || kind === 'warmup' ? '#FFFFFF' : colors.black} /></GlassButton>
          <GlassButton size={64} label="Skip to next step" onPress={() => { stopCue(); set(skip({ banked: run.banked, resumedAt: run.resumedAt }, phases)); }}><Icon name="forward.fill" size={18} /></GlassButton>
        </Row>
        <T v="footnote" color={colors.faint} style={{ textAlign: 'center', marginTop: space.sm }}>Hold the stop button to end</T>
      </View>
    </View>
  );
}

function Metric({ value, unit }: { value: string; unit: string }) {
  return (
    <Row gap={4} style={{ alignItems: 'baseline' }}>
      <T v="title" style={type.num}>{value}</T>
      <T v="footnote" color={colors.dim}>{unit}</T>
    </Row>
  );
}

/** Big rounded digits; in the final countdown each second pops and turns amber. */
function Digits({ value, final, second }: { value: string; final: boolean; second: number }) {
  const reduced = useReducedMotion();
  const pop = useSharedValue(1);
  useEffect(() => {
    if (final && !reduced) pop.set(withSequence(withTiming(1.12, { duration: 90 }), withSpring(1, { duration: 450, dampingRatio: 0.5 })));
  }, [second, final]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <Animated.Text style={[type.hero, { fontSize: 84, lineHeight: 96, color: final ? colors.amber : colors.text, transitionProperty: 'color', transitionDuration: 200 } as any, st]}>{value}</Animated.Text>
  );
}
