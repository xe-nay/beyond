import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { byId, exercise } from '../src/catalog';
import { STEP_LABEL } from '../src/domain/steps';
import { regionsOf } from '../src/domain/taxonomy';
import { ExerciseImage } from '../src/components/ExerciseImage';
import { Icon } from '../src/components/Icon';
import { Button, Chip, Press, Row, Segmented, Stepper, T } from '../src/components/ui';
import { REGION_NAMES } from '../src/domain/calc';
import { formatClock, secondsSpan } from '../src/domain/intervals';
import { MOST_SECONDS } from '../src/domain/timed';
import { usePlanned } from '../src/planned';
import { colors, space } from '../src/theme';

/** Edit sets, reps, effort, rest, warm-ups and superset group — for a session or a program day. */
export default function PrescriptionSheet() {
  const router = useRouter();
  const { planned: p, patch } = usePlanned();
  const [howTo, setHowTo] = useState(false);
  if (!p) return null;
  const e = exercise(p.exerciseId);

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.xl }}>
      {e && (
        <View style={{ gap: space.md }}>
          {/* The demonstration loops start and peak frames of the movement. */}
          <ExerciseImage exercise={e} style={{ height: 220 }} />
          <View style={{ gap: 4 }}>
            <T v="title">{e.name}</T>
            <T v="footnote" color={colors.dim}>{regionsOf([e.id], byId).primary.map((r) => REGION_NAMES[r]).join(' · ')}</T>
          </View>
          {e.steps.length > 0 && (
            <View style={{ gap: space.sm }}>
              <Press onPress={() => setHowTo(!howTo)}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="headline" color={colors.cyan}>How to</T>
                  <Icon name={howTo ? 'chevron.down' : 'chevron.right'} size={14} color={colors.cyan} />
                </Row>
              </Press>
              {howTo && (
                <Animated.View entering={FadeIn.duration(180)} style={{ gap: space.sm }}>
                  {e.steps.map((step, n) => (
                    <Row key={n} style={{ alignItems: 'flex-start' }}>
                      <T v="headline" color={colors.cyan} style={{ width: 22 }}>{n + 1}</T>
                      <T v="callout" color={colors.dim} style={{ flex: 1 }}>{step}</T>
                    </Row>
                  ))}
                  <Press onPress={() => router.push(`/exercise/${e.id}`)}><T v="footnote" color={colors.faint}>Muscles, history and alternatives</T></Press>
                </Animated.View>
              )}
            </View>
          )}
        </View>
      )}
      <Row>
        <Stepper label="Sets" value={p.sets} onChange={(sets) => patch({ sets })} min={1} max={10} />
        <Stepper label="Warm-ups" value={p.warmupSets ?? 0} onChange={(warmupSets) => patch({ warmupSets })} min={0} max={5} />
      </Row>
      {(e?.timed || p.hold) && (
        <Segmented options={[{ value: 'time', label: 'Counted in time' }, { value: 'reps', label: 'In reps' }]} value={p.hold ? 'time' : 'reps'}
          onChange={(v) => patch(v === 'reps' ? { hold: null } : { hold: { minSeconds: e?.timed?.[0] ?? 30, maxSeconds: e?.timed?.[1] ?? 60 }, warmupSets: 0, technique: undefined })} />
      )}
      {p.hold ? (
        <Row>
          <Stepper label="At least" value={p.hold.minSeconds} onChange={(v) => patch({ hold: { minSeconds: v, maxSeconds: Math.max(v, p.hold!.maxSeconds) } })} step={p.hold.minSeconds >= 120 ? 30 : 5} min={5} max={MOST_SECONDS} clock format={secondsSpan} />
          <Stepper label="At most" value={p.hold.maxSeconds} onChange={(v) => patch({ hold: { minSeconds: Math.min(v, p.hold!.minSeconds), maxSeconds: v } })} step={p.hold.maxSeconds > 120 ? 30 : 5} min={5} max={MOST_SECONDS} clock format={secondsSpan} />
        </Row>
      ) : <Row>
        <Stepper label="Min reps" value={p.minReps} onChange={(minReps) => patch({ minReps, maxReps: Math.max(minReps, p.maxReps) })} min={1} max={50} />
        <Stepper label="Max reps" value={p.maxReps} onChange={(maxReps) => patch({ maxReps, minReps: Math.min(maxReps, p.minReps) })} min={1} max={50} />
      </Row>}
      <Row>
        {!p.hold && <Stepper label="Target RIR" value={p.rir} onChange={(rir) => patch({ rir })} min={0} max={5} />}
        <Stepper label="Rest" value={p.restSeconds} onChange={(restSeconds) => patch({ restSeconds })} step={15} min={15} max={600} clock format={formatClock} />
      </Row>
      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Superset</T>
        <Row gap={space.sm}>
          {['', 'A', 'B', 'C'].map((g) => (
            <Chip key={g} label={g || 'None'} active={(p.superset ?? '') === g} onPress={() => patch({ superset: g || undefined })} />
          ))}
        </Row>
      </View>
      {/* Intensity technique after the working set: a drop set (lighter, no rest) or rest-pause (same
          weight, short pauses). Logged as their own mini-sets, which progression leaves out. */}
      {!p.hold && <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Technique</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          <Chip label="None" active={!p.technique} onPress={() => patch({ technique: undefined })} />
          <Chip label={STEP_LABEL.drop.name} active={p.technique?.kind === 'drop'} onPress={() => patch({ technique: { kind: 'drop', count: 2, dropPercent: 20, on: p.technique?.on ?? 'last' } })} />
          <Chip label={STEP_LABEL.restPause.name} active={p.technique?.kind === 'restPause'} onPress={() => patch({ technique: { kind: 'restPause', count: 3, restSeconds: 15, on: p.technique?.on ?? 'last' } })} />
        </Row>
        {p.technique && (
          <>
            <Row>
              <Stepper label={`${STEP_LABEL[p.technique.kind].one.replace(/^./, (c) => c.toUpperCase())}s`} value={p.technique.count} onChange={(count) => patch({ technique: { ...p.technique!, count } })} min={1} max={5} />
              {p.technique.kind === 'drop'
                ? <Stepper label="Drop %" value={p.technique.dropPercent ?? 20} onChange={(dropPercent) => patch({ technique: { ...p.technique!, dropPercent } })} step={5} min={10} max={50} />
                : <Stepper label="Pause" value={p.technique.restSeconds ?? 15} onChange={(restSeconds) => patch({ technique: { ...p.technique!, restSeconds } })} step={5} min={5} max={45} format={(v) => `${v}s`} />}
            </Row>
            <Row gap={space.sm}>
              <Chip label="Last set" active={p.technique.on === 'last'} onPress={() => patch({ technique: { ...p.technique!, on: 'last' } })} />
              <Chip label="Every set" active={p.technique.on === 'all'} onPress={() => patch({ technique: { ...p.technique!, on: 'all' } })} />
            </Row>
            <T v="footnote" color={colors.dim}>
              {p.technique.kind === 'drop'
                ? `After the ${p.technique.on === 'last' ? 'last set' : 'each set'}: ${p.technique.count} × drop the weight by ${p.technique.dropPercent ?? 20}% and go again close to failure, no rest.`
                : `After the ${p.technique.on === 'last' ? 'last set' : 'each set'}: ${p.technique.count} ${STEP_LABEL.restPause.one}s with the same weight, ${p.technique.restSeconds ?? 15}s apart.`}
            </T>
          </>
        )}
      </View>}
      <Row>
        <Button style={{ flex: 1 }} title="Done" onPress={() => router.back()} />
        <Button kind="danger" icon="trash" onPress={() => { patch(null); router.back(); }} />
      </Row>
    </ScrollView>
  );
}
