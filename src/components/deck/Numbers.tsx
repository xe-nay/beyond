// The calculations behind the set, shown plainly: the estimated max, the volume, how the sets fell off.
import { View } from 'react-native';

import { e1rmWithRir, estimateOf, fatigueIndex, repDrop, rirToRpe, totalLoad, volumeLoad } from '../../domain/calc';
import { formatClock } from '../../domain/intervals';
import { formatWeight, toDisplay } from '../../domain/plates';
import type { StepKind, Unit, WorkoutSet } from '../../domain/types';
import { colors, type } from '../../theme';
import { Row, T } from '../ui';

export function Numbers({ sets, draft, unit, body, bodyweight, holding }: {
  sets: WorkoutSet[]; draft: { kg: number; reps: number; rir: number | null; warmup: boolean; implements: 1 | 2; technique?: StepKind; seconds?: number };
  unit: Unit; body: number | null; bodyweight: boolean; holding: boolean;
}) {
  // The set as it would be logged (both dumbbells, the body weight a bodyweight exercise moves), so the
  // estimate here is the one every other screen shows (calc.estimateOf).
  // A warm-up, a step or a hold gets no estimate, as when logged.
  const set: WorkoutSet = { id: 'draft', exerciseId: '', reps: draft.reps, loadKg: draft.kg, implements: draft.implements, ...(body !== null ? { bodyKg: body } : {}), rir: draft.rir, warmup: draft.warmup, ...(draft.technique ? { technique: draft.technique } : {}), ...(holding ? { seconds: draft.seconds ?? 0 } : {}), completedAt: '', restSeconds: null };
  const est = estimateOf(set);
  // The effort-adjusted figure only where the estimate itself applies (not for warm-ups, steps or holds).
  const estRir = est === null ? null : e1rmWithRir(totalLoad(set), draft.reps, draft.rir);
  const drop = repDrop(sets);
  const fi = fatigueIndex(sets);
  const rests = sets.map((x) => x.restSeconds).filter((x): x is number => x !== null);
  const items: [string, string, string][] = [
    ['e1RM', est ? `${formatWeight(est, unit)} ${unit}` : '—', draft.warmup || draft.technique || holding ? 'No estimate for warm-ups, steps or holds' : body !== null ? 'Epley on the body weight moved plus any added load, up to 10 reps' : bodyweight ? 'No body weight logged: the added load only' : draft.implements === 2 ? 'Epley on the total of both dumbbells' : 'Epley: load × (1 + reps/30), up to 10 reps'],
    ['e1RM with RIR', estRir ? `${formatWeight(estRir, unit)} ${unit}` : '—', 'Uses reps + reps in reserve'],
    ['RPE', draft.rir === null ? '—' : String(rirToRpe(draft.rir) ?? '≤5'), 'RPE = 10 − RIR'],
    ['Volume', `${Math.round(toDisplay(volumeLoad(sets), unit)).toLocaleString()} ${unit}`, 'Working sets: total load × reps (both dumbbells counted)'],
    ['Rep drop', drop ? `${Math.round(drop.percent)}%` : '—', 'First to last set at the same load'],
    ['Fatigue index', fi === null ? '—' : `${Math.round(fi)}%`, 'Best set volume to last set volume'],
    ['Avg rest', rests.length ? formatClock(rests.reduce((a, b) => a + b, 0) / rests.length) : '—', 'Measured between logged sets'],
  ];
  return (
    <View style={{ gap: 2 }}>
      {items.map(([k, v, why]) => (
        <Row key={k} style={{ paddingVertical: 7, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <T v="label">{k}</T>
            <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0, fontWeight: '400' }}>{why}</T>
          </View>
          <T v="headline" color={colors.cyan} style={type.num}>{v}</T>
        </Row>
      ))}
    </View>
  );
}
