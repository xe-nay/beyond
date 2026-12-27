import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { exercise } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Box } from '../src/components/Panel';
import { Button, Chip, Press, Row, Stepper, T, Toggle } from '../src/components/ui';
import { confirmRemove } from '../src/confirm';
import { weekOf } from '../src/domain/taxonomy';
import { applyBlock, blockEnd, newBlock } from '../src/domain/mesocycle';
import type { ProgressionRule, TrainingBlock } from '../src/domain/types';
import { dayLabel } from '../src/meals';
import { today, uid, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

const RULES: { id: ProgressionRule; label: string; detail: string }[] = [
  { id: 'rir', label: 'RIR', detail: 'Reps and RIR set the weight (the app’s rule)' },
  { id: 'double', label: 'Double', detail: 'Same weight until every set tops the range' },
  { id: 'reps', label: 'Reps', detail: 'Weights stay; reps go up' },
  { id: 'fixed', label: 'Fixed', detail: 'The plan’s weights, nothing suggested' },
];
const PRIORITY = ['essential', 'high', 'optional'] as const;

/**
 * Training blocks: a few weeks with their own sets and reps in reserve, an optional deload week,
 * exercise priorities and a progression rule, laid over the workouts already planned. Only workouts not
 * started change, and only from the date chosen, so a block can be revised part way through.
 */
export default function Blocks() {
  const s = useStore();
  const [open, setOpen] = useState<TrainingBlock | null>(null);
  if (open) return <Editor value={open} onClose={() => setOpen(null)} />;
  const monday = weekOf(today()).from;
  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <View style={{ gap: 2 }}>
        <T v="title">Training blocks</T>
        <T v="footnote" color={colors.dim}>Weeks with their own sets and effort, and a deload when you want one, laid over your planned workouts. Workouts done or started are never changed.</T>
      </View>
      {s.blocks.length === 0 && <T v="footnote" color={colors.faint}>No blocks yet.</T>}
      {[...s.blocks].sort((a, b) => b.from.localeCompare(a.from)).map((b) => (
        <Press key={b.id} onPress={() => setOpen(b)} style={styles.item} label={`Open ${b.name}`}>
          <Row gap={space.sm}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="headline">{b.name}</T>
              <T v="footnote" color={colors.dim}>{dayLabel(b.from)} to {dayLabel(blockEnd(b))} · {b.weeks.length} weeks{b.weeks.some((w) => w.deload) ? ' · deload' : ''}{b.appliedFrom ? ` · applied from ${dayLabel(b.appliedFrom)}` : ' · not applied'}</T>
            </View>
            <Icon name="chevron.right" size={12} color={colors.faint} />
          </Row>
        </Press>
      ))}
      <Button kind="secondary" icon="plus" title="New block" onPress={() => { const b = newBlock(uid(), `Block ${s.blocks.length + 1}`, monday, 4, true); s.saveBlock(b); setOpen(b); }} />
      {s.blockUndo && <Button kind="secondary" icon="arrow.uturn.backward" title="Undo the last apply" onPress={() => s.undoBlock()} />}
    </ScrollView>
  );
}

function Editor({ value, onClose }: { value: TrainingBlock; onClose: () => void }) {
  const s = useStore();
  const [b, setB] = useState(value);
  const [from, setFrom] = useState<'today' | 'start'>(b.from < today() ? 'today' : 'start');
  const [applied, setApplied] = useState<number | null>(null);
  const save = (next: TrainingBlock) => { setB(next); s.saveBlock(next); setApplied(null); };
  const fromDate = from === 'today' && today() > b.from ? today() : b.from;
  const end = blockEnd(b);
  // The exercises planned in the block's weeks, for priorities.
  const planned = useMemo(() => s.sessions.filter((x) => x.date >= b.from && x.date <= end && !x.finishedAt), [s.sessions, b.from, end]);
  const ids = [...new Set(planned.flatMap((x) => (x.base ?? x.plan).map((p) => p.exerciseId)))];
  const preview = useMemo(() => applyBlock(s.sessions, b, fromDate), [s.sessions, b, fromDate]);
  const kept = planned.filter((x) => x.startedAt || x.sets.length || x.date < fromDate).length;
  const shift = (d: string, days: number) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + days); return today(x); };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between' }}>
        <Press onPress={onClose} hitSlop={10} label="Back"><Row gap={4}><Icon name="chevron.left" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>Blocks</T></Row></Press>
        <Press onPress={() => confirmRemove('Delete this block?', 'Workouts it changed that are not started go back to their imported plan. Workouts done stay as they are.', 'Delete', () => { s.deleteBlock(b.id); onClose(); })} hitSlop={10} label="Delete block">
          <T v="label" color={colors.red}>Delete</T>
        </Press>
      </Row>
      <TextInput value={b.name} onChangeText={(name) => save({ ...b, name })} style={styles.name} accessibilityLabel="Block name" />

      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Starts</T>
        <Row gap={space.sm} style={{ alignItems: 'center' }}>
          <Press onPress={() => save({ ...b, from: shift(b.from, -7) })} style={styles.round} label="A week earlier"><Icon name="chevron.left" size={14} /></Press>
          <T v="headline" style={{ flex: 1, textAlign: 'center' }}>Monday {dayLabel(b.from)}</T>
          <Press onPress={() => save({ ...b, from: shift(b.from, 7) })} style={styles.round} label="A week later"><Icon name="chevron.right" size={14} /></Press>
        </Row>
      </View>

      <View style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="caption" color={colors.faint}>Weeks</T>
          <Row gap={space.md}>
            {b.weeks.length > 1 && <Press onPress={() => save({ ...b, weeks: b.weeks.slice(0, -1) })} hitSlop={10} label="One week less"><T v="label" color={colors.dim}>− Week</T></Press>}
            {b.weeks.length < 12 && <Press onPress={() => save({ ...b, weeks: [...b.weeks, { setsDelta: 0, rirDelta: 0, deload: false }] })} hitSlop={10} label="One week more"><T v="label" color={colors.cyan}>+ Week</T></Press>}
          </Row>
        </Row>
        {b.weeks.map((w, i) => (
          <Box key={i} style={[styles.week, w.deload && { borderColor: alpha(colors.amber, 0.5) }]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="headline">Week {i + 1}{w.deload ? ' · deload' : ''}</T>
              <Row gap={space.sm}><T v="footnote" color={colors.dim}>Deload</T><Toggle value={w.deload} onChange={(v) => save({ ...b, weeks: b.weeks.map((x, j) => (j === i ? { ...x, deload: v } : x)) })} /></Row>
            </Row>
            {w.deload ? (
              <T v="footnote" color={colors.dim}>Half the sets, 2 more reps in reserve, optional steps and optional exercises left out.</T>
            ) : (
              <Row gap={space.lg}>
                <Stepper label="Sets per exercise" value={w.setsDelta} min={-3} max={3} format={(v) => (v > 0 ? `+${v}` : String(v))} onChange={(v) => save({ ...b, weeks: b.weeks.map((x, j) => (j === i ? { ...x, setsDelta: v } : x)) })} />
                <Stepper label="Reps in reserve" value={w.rirDelta} min={-2} max={3} format={(v) => (v > 0 ? `+${v}` : String(v))} onChange={(v) => save({ ...b, weeks: b.weeks.map((x, j) => (j === i ? { ...x, rirDelta: v } : x)) })} />
              </Row>
            )}
          </Box>
        ))}
        <T v="footnote" color={colors.faint}>Changes are from each workout’s imported plan: 0 keeps it as planned. Nothing goes up by itself from week to week.</T>
      </View>

      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Progression</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>{RULES.map((r) => <Chip key={r.id} label={r.label} active={b.progression === r.id} onPress={() => save({ ...b, progression: r.id })} />)}</Row>
        <T v="footnote" color={colors.dim}>{RULES.find((r) => r.id === b.progression)!.detail}</T>
      </View>

      {ids.length > 0 && (
        <View style={{ gap: space.sm }}>
          <T v="caption" color={colors.faint}>Priorities</T>
          {ids.map((id) => {
            const cur = b.priorities[id];
            return (
              <View key={id} style={{ gap: 6 }}>
                <T v="label" numberOfLines={1}>{exercise(id)?.name ?? id}</T>
                <Row gap={space.sm}>
                  {PRIORITY.map((pr) => <Chip key={pr} label={pr[0].toUpperCase() + pr.slice(1)} active={cur === pr} onPress={() => {
                    const next = { ...b.priorities };
                    if (cur === pr) delete next[id]; else next[id] = pr;
                    save({ ...b, priorities: next });
                  }} />)}
                </Row>
              </View>
            );
          })}
        </View>
      )}

      <Box style={styles.panel}>
        <T v="caption" color={colors.faint}>Apply</T>
        {b.from < today() && (
          <Row gap={space.sm}>
            <Chip label={`From today`} active={from === 'today'} onPress={() => setFrom('today')} />
            <Chip label={`From ${dayLabel(b.from)}`} active={from === 'start'} onPress={() => setFrom('start')} />
          </Row>
        )}
        <T v="footnote" color={colors.dim}>{preview.changes.length} workout{preview.changes.length === 1 ? '' : 's'} change{kept ? ` · ${kept} done, started or earlier stay as they are` : ''}</T>
        {preview.changes.slice(0, 12).map((c) => (
          <Row key={c.sessionId} gap={space.sm}>
            <T v="footnote" color={colors.faint} style={{ width: 54 }}>W{c.week}</T>
            <T v="footnote" style={{ flex: 1 }} numberOfLines={1}>{dayLabel(c.date)} · {c.name}</T>
            <T v="footnote" color={colors.dim}>{c.detail}</T>
          </Row>
        ))}
        {preview.changes.length > 12 && <T v="footnote" color={colors.faint}>and {preview.changes.length - 12} more</T>}
        <Button kind="lime" icon="checkmark" title={applied !== null ? `Applied to ${applied}` : 'Apply to the plan'} disabled={!preview.changes.length} onPress={() => setApplied(s.applyBlock(b.id, fromDate))} />
      </Box>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  item: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, minHeight: 56 },
  week: { gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  panel: { gap: space.sm, backgroundColor: colors.surface2, borderRadius: radius.lg, padding: space.lg },
  round: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 22, fontWeight: '700', color: colors.text, paddingVertical: 6 },
});
