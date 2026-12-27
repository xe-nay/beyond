import { machineById, settingsText, usesGps } from '../domain/machines';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { cueWords, formatPaceRange, tracksDistance } from '../domain/track';
import { formatClock, phaseTitle, plannedKm, segmentsOf, timeline, totalSeconds, type Phase, type PhaseKind } from '../domain/intervals';
import type { CardioSession, PaceRange } from '../domain/types';
import { confirmRemove } from '../confirm';
import { today, useStore } from '../store';
import { colors, space, type } from '../theme';
import { SessionLine } from './CardioVisuals';
import { Icon, type IconName } from './Icon';
import { Button, Press, Row, T } from './ui';
import { Shell } from './WorkoutCard';

export const ACTIVITY_ICON: Record<string, IconName> = {
  Running: 'figure.run', Walking: 'figure.walk', Cycling: 'bicycle', Rowing: 'figure.rower', Swimming: 'figure.pool.swim',
  Elliptical: 'figure.elliptical', Stairs: 'figure.stair.stepper', HIIT: 'figure.highintensity.intervaltraining',
};

const NAME: Record<PhaseKind, string> = { warmup: 'Warm-up', work: 'Work', recovery: 'Recover', cooldown: 'Cool-down' };

/**
 * A planned cardio session: what it is in figures, its phases to scale in one line, what is asked in each where
 * something is, every step on request, the notes, and Edit / Start.
 */
export function CardioPlanCard({ c, canStart }: { c: CardioSession; canStart: boolean }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [steps, setSteps] = useState(false);
  const [more, setMore] = useState(false);
  const p = c.plan!;
  const unit = p.paceUnit ?? 'km';
  const phases = timeline(p);
  const total = totalSeconds(p);
  const km = usesGps(p) ? plannedKm(phases) : null;
  const row = (key: string, x: Phase, label: string) => ({ key, kind: x.kind, label, time: formatClock(x.seconds), cue: cueWords(x.cue), pace: usesGps(p) ? x.pace : null, settings: settingsText(x.settings) });
  const segmented = !!segmentsOf(p);
  // Each kind once with how many times it comes; a session of segments lists every segment of a round.
  const rows = (['warmup', 'work', 'recovery', 'cooldown'] as PhaseKind[]).flatMap((k) => {
    const of = phases.filter((y) => y.kind === k && !y.step);
    if (!of.length) return k === 'work' && segmented ? phases.filter((y) => y.step && y.round === 1).map((y) => row(`s${y.step}`, y, `Segment ${y.step}${p.rounds > 1 ? ` × ${p.rounds}` : ''}`)) : [];
    return [row(k, of[0], of.length > 1 ? `${NAME[k]} × ${of.length}` : NAME[k])];
  });
  const start = () => {
    useStore.getState().set({ cardioRun: { id: c.id, date: today(), plan: p, banked: 0, resumedAt: Date.now() } });
    router.push('/cardio-run');
  };

  const machine = machineById(p.machine)?.name;
  const plain = !segmented && p.rounds > 1 && p.recoverySeconds > 0;
  // Its warm-up and cool-down say nothing but their time in a plain session: one line for both.
  const quiet = (x: (typeof rows)[number]) => plain && !x.cue && !x.pace && !x.settings;
  const ends = plain ? rows.filter((x) => (x.kind === 'warmup' || x.kind === 'cooldown') && !x.pace && !x.settings) : [];
  const listed = rows.filter((x) => !ends.includes(x) && !quiet(x));
  return (
    <Shell>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={space.sm} style={{ flex: 1 }}><Icon name={ACTIVITY_ICON[c.activity] ?? 'figure.run'} size={18} color={colors.cyan} /><T v="headline" numberOfLines={1} style={{ flexShrink: 1 }}>{c.name ?? c.activity}{machine ? ` · ${machine}` : ''}</T></Row>
        <Press onPress={() => confirmRemove(`Remove ${c.name ?? c.activity}?`, `It is taken off ${c.date === today() ? 'today' : c.date}.`, 'Remove', () => useStore.getState().removePlanned(c.id))} label="Remove" hitSlop={12}><Icon name="trash" size={16} color={colors.dim} /></Press>
      </Row>

      {/* What it is, in figures: so many times so long; or how long it takes. */}
      <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View accessible accessibilityLabel={plain ? `${p.rounds} times ${formatClock(p.workSeconds)}, ${formatClock(p.recoverySeconds)} easy between` : `${formatClock(total)} in all`}>
          {plain ? <Row gap={10} style={{ alignItems: 'baseline' }}><T style={styles.big}>{p.rounds}</T><T style={[styles.big, { fontSize: 26, color: colors.steel }]}>×</T><T style={[styles.big, { color: colors.cyan }]}>{formatClock(p.workSeconds)}</T></Row> : <T style={styles.big}>{formatClock(total)}</T>}
          <T v="footnote" color={colors.dim}>{plain ? `${formatClock(p.recoverySeconds)} easy between` : segmented ? `${segmentsOf(p)!.length} segments${p.rounds > 1 ? ` × ${p.rounds}` : ''}` : 'in all'}</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {plain && <T style={{ ...type.num, fontSize: 17, fontWeight: '600' }}>{formatClock(total)}</T>}
          {km !== null && <T v="footnote" color={colors.dim}>≈ {(unit === 'mi' ? km / 1.609344 : km).toFixed(1)} {unit}</T>}
        </View>
      </Row>
      <SessionLine phases={phases} height={8} />
      {ends.length > 0 && <Row style={{ justifyContent: 'space-between', marginTop: -space.sm }}>{ends.map((x) => <T key={x.key} v="footnote" color={colors.dim}>{x.label} {x.time}</T>)}</Row>}

      {listed.length > 0 && <View style={{ gap: space.sm }}>
        {listed.map((x) => (
          <View key={x.key}>
            <Row style={{ justifyContent: 'space-between' }}><T v="headline">{x.label}</T><T v="headline" color={colors.dim} style={type.num}>{x.time}</T></Row>
            <Detail cue={x.cue} pace={x.pace} unit={unit} settings={x.settings} />
          </View>
        ))}
      </View>}

      <Press onPress={() => setSteps(!steps)} haptic={false} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
        <Row gap={6}>
          <T v="footnote" color={colors.dim}>{steps ? 'Hide the steps' : `All ${phases.length} steps`}</T>
          <Icon name={steps ? 'chevron.up' : 'chevron.down'} size={11} color={colors.dim} />
        </Row>
      </Press>
      {steps && (
        <Animated.View entering={reduced ? undefined : FadeIn.duration(180)} layout={reduced ? undefined : LinearTransition.duration(200)} style={{ gap: 6 }}>
          {phases.map((x, i) => (
            <Row key={i} style={{ alignItems: 'flex-start' }}>
              <T v="footnote" color={colors.faint} style={[type.num, { width: 22 }]}>{i + 1}</T>
              <View style={{ flex: 1 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="callout" color={x.kind === 'work' ? colors.text : colors.dim}>{phaseTitle(p, x)} · {formatClock(x.seconds)}</T>
                  <T v="footnote" color={colors.faint} style={type.num}>{formatClock(x.start)}–{formatClock(x.end)}</T>
                </Row>
                <Detail cue={cueWords(x.cue)} pace={usesGps(p) ? x.pace : null} unit={unit} settings={settingsText(x.settings)} />
              </View>
            </Row>
          ))}
        </Animated.View>
      )}
      {!!c.notes && (
        <Press onPress={() => setMore(!more)} haptic={false}>
          <T v="callout" color={colors.dim} numberOfLines={more ? undefined : 3}>{c.notes}</T>
          {!more && c.notes.length > 140 && <T v="footnote" color={colors.cyan}>More</T>}
        </Press>
      )}
      <Row gap={space.sm}>
        <Button kind="secondary" side={canStart ? 'left' : undefined} title="Edit" onPress={() => router.push({ pathname: '/cardio', params: { id: c.id } })} style={{ flex: 1 }} />
        {canStart && <Button side="right" title="Start" icon="play.fill" onPress={start} style={{ flex: 2 }} />}
      </Row>
    </Shell>
  );
}
const styles = StyleSheet.create({ big: { ...type.num, fontSize: 44, lineHeight: 48, fontWeight: '700', letterSpacing: -1 } });

function Detail({ cue, pace, unit, settings }: { cue: string; pace: PaceRange | null; unit: 'km' | 'mi'; settings?: string }) {
  if (!cue && !pace && !settings) return null;
  return (
    <Row gap={6} style={{ flexWrap: 'wrap' }}>
      {!!settings && <T v="footnote" color={colors.cyan} style={type.num}>{settings}</T>}
      {!!pace && <T v="footnote" color={colors.cyan} style={type.num}>{formatPaceRange(pace, unit)}</T>}
      {!!cue && <T v="footnote" color={colors.dim}>{cue}</T>}
    </Row>
  );
}
