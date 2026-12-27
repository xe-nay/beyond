import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { byId } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Box } from '../src/components/Panel';
import { Card, Chip, Press, Row, Segmented, Stepper, T } from '../src/components/ui';
import { doseAdvice } from '../src/domain/coach';
import { MUSCLES, weekOf, type Muscle } from '../src/domain/taxonomy';
import { shown, suggestedRange, weekRegions, weekVolume } from '../src/domain/volume';
import { REGION_NAMES } from '../src/domain/calc';
import type { Count } from '../src/domain/taxonomy';
import type { Region } from '../src/domain/types';
import { today, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

const GROUPS = [
  { key: 'chest', label: 'Chest' }, { key: 'back', label: 'Back' }, { key: 'shoulders', label: 'Shoulders' },
  { key: 'arms', label: 'Arms' }, { key: 'core', label: 'Core' }, { key: 'glutes', label: 'Glutes' }, { key: 'legs', label: 'Legs' },
];
const MAX = 20;

/** One muscle's week: your range as a band, done direct (solid), done helper (lighter), still planned (outline). */
function Lane({ w, range, weight }: { w: { done: Count; remaining: Count }; range?: { min: number; max: number }; weight: 0 | 0.5 | 1 }) {
  const X = (v: number) => `${Math.min(100, (v / MAX) * 100)}%` as const;
  const helper = weight * w.done.secondary;
  return (
    <View style={styles.lane} accessible accessibilityLabel={`${w.done.direct} direct sets done${helper ? `, ${helper} from helper sets` : ''}, ${w.remaining.direct} still planned${range ? `, range ${range.min} to ${range.max}` : ', no range'}`}>
      {range && <Box style={[styles.band, { left: X(range.min), width: X(range.max - range.min) }]} />}
      <View style={[styles.bar, { width: X(w.done.direct), backgroundColor: colors.cyan }]} />
      {helper > 0 && <View style={[styles.bar, { left: X(w.done.direct), width: X(helper), backgroundColor: alpha(colors.cyan, 0.45) }]} />}
      {w.remaining.direct > 0 && <View style={[styles.bar, styles.planned, { left: X(w.done.direct + helper), width: X(w.remaining.direct) }]} />}
    </View>
  );
}

/**
 * Weekly volume per muscle: your priority muscles first, every muscle monitored. Ranges are yours, or
 * suggested from what you trained and tolerated recently (said so), or absent: there is no universal target.
 * Helper sets are shown apart and weighted for display only.
 */
export default function VolumeTargets() {
  const s = useStore();
  const p = s.profile;
  const weight = p.helperWeight ?? 0.5;
  const week = weekOf(today());
  const [open, setOpen] = useState<string | null>(null);
  const [level, setLevel] = useState<'muscles' | 'regions'>('muscles');
  // One list for both levels: a muscle id, or "region:<id>" for a whole region (overall chest counts each set once).
  type Item = { key: string; name: string; done: Count; remaining: Count; projectedDirect: number; target: Muscle | { region: Region } };
  const items: Item[] = useMemo(() => level === 'muscles'
    ? weekVolume(s.sessions, byId, week).map((w) => ({ key: w.muscle, name: MUSCLES[w.muscle].name, done: w.done, remaining: w.remaining, projectedDirect: w.projectedDirect, target: w.muscle }))
    : weekRegions(s.sessions, byId, week).map((w) => ({ key: `region:${w.region}`, name: `${REGION_NAMES[w.region]} (overall)`, done: w.done, remaining: w.remaining, projectedDirect: w.projectedDirect, target: { region: w.region } })), [s.sessions, week.from, level]);
  const priority = new Set(p.priorityMuscles ?? []);
  const ranges = p.muscleRanges ?? {};
  const order = [...items].sort((a, b) => Number(priority.has(b.key)) - Number(priority.has(a.key)) || b.done.direct + b.remaining.direct - (a.done.direct + a.remaining.direct));
  const setRange = (k: string, r: { min: number; max: number } | null) => {
    const next = { ...ranges };
    if (r) next[k] = r; else delete next[k];
    s.setProfile({ muscleRanges: next });
  };
  const star = (k: string) => s.setProfile({ priorityMuscles: priority.has(k) ? [...priority].filter((x) => x !== k) : [...priority, k] });
  const own = p.volumeTargets ?? {};
  const setGroup = (key: string, v: number) => { const next = { ...own }; if (v > 0) next[key] = v; else delete next[key]; s.setProfile({ volumeTargets: next }); };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 80 }}>
      <View style={{ gap: 2 }}>
        <T v="title">Volume this week</T>
        <T v="footnote" color={colors.dim}>Direct sets per muscle: done, and still planned. Each set counts once per muscle. Star the muscles you prioritise; a range is yours to set, or suggested from your recent weeks.</T>
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="caption" color={colors.dim}>Helper sets count as</T>
        <Segmented options={[{ value: 0, label: '0' }, { value: 0.5, label: '½' }, { value: 1, label: '1' }]} value={weight} onChange={(v) => s.setProfile({ helperWeight: v as 0 | 0.5 | 1 })} style={{ width: 150 }} />
      </Row>
      <Row gap={space.md} style={{ flexWrap: 'wrap' }}>
        <Row gap={4}><View style={[styles.key, { backgroundColor: colors.cyan }]} /><T v="footnote" color={colors.dim}>done</T></Row>
        <Row gap={4}><View style={[styles.key, { backgroundColor: alpha(colors.cyan, 0.45) }]} /><T v="footnote" color={colors.dim}>helper</T></Row>
        <Row gap={4}><View style={[styles.key, styles.planned]} /><T v="footnote" color={colors.dim}>planned</T></Row>
        <Row gap={4}><View style={[styles.key, { backgroundColor: alpha(colors.cyan, 0.16), borderWidth: 1, borderColor: alpha(colors.cyan, 0.5) }]} /><T v="footnote" color={colors.dim}>your range</T></Row>
      </Row>
      <Segmented options={[{ value: 'muscles', label: 'Muscles' }, { value: 'regions', label: 'Regions' }]} value={level} onChange={setLevel} />
      {order.filter((w) => priority.has(w.key) || w.done.direct + w.done.secondary + w.remaining.direct > 0 || open === w.key).map((w) => {
        const r = ranges[w.key];
        const sug = open === w.key ? suggestedRange(s.sessions, byId, w.target, week.from) : null;
        const total = shown(w.done, weight);
        return (
          <Card key={w.key} onPress={() => setOpen(open === w.key ? null : w.key)} style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={6} style={{ flex: 1 }}>
                <Press onPress={() => star(w.key)} hitSlop={12} label={priority.has(w.key) ? `Remove ${w.name} from priorities` : `Make ${w.name} a priority`}>
                  <Icon name={priority.has(w.key) ? 'star.fill' : 'star'} size={16} color={priority.has(w.key) ? colors.lime : colors.faint} />
                </Press>
                <T v="headline" numberOfLines={1} style={{ flex: 1 }}>{w.name}</T>
              </Row>
              <T v="label" color={r && w.projectedDirect < r.min ? colors.amber : colors.dim}>{Math.round(total * 10) / 10}{w.remaining.direct ? ` + ${w.remaining.direct} planned` : ''}{r ? ` · ${r.min}–${r.max}` : ''}</T>
            </Row>
            <Lane w={w} range={r} weight={weight} />
            {open === w.key && (
              <View style={{ gap: space.sm }}>
                <T v="footnote" color={colors.dim}>Done: {w.done.direct} direct, {w.done.secondary} helper. Still planned: {w.remaining.direct} direct. {r ? 'Range: yours.' : 'No range set.'}</T>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="label">From{r ? '' : ' (not set)'}</T><Stepper value={r?.min ?? sug?.min ?? 6} onChange={(min) => setRange(w.key, { min, max: Math.max(min, r?.max ?? min + 4) })} min={0} max={30} />
                </Row>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="label">To</T><Stepper value={r?.max ?? sug?.max ?? 10} onChange={(max) => setRange(w.key, { min: Math.min(max, r?.min ?? Math.max(0, max - 4)), max })} min={0} max={30} />
                </Row>
                <Row gap={6} style={{ flexWrap: 'wrap' }}>
                  {sug ? <Chip label={`Suggested ${sug.min}–${sug.max} (your last ${sug.weeks} weeks)`} onPress={() => setRange(w.key, { min: sug.min, max: sug.max })} /> : <T v="footnote" color={colors.faint}>No suggestion: fewer than three recent weeks trained this muscle.</T>}
                  {r && <Chip label="No range" onPress={() => setRange(w.key, null)} />}
                </Row>
                <T v="footnote" color={colors.cyan}>{doseAdvice({ sessions: s.sessions, checks: s.checks, byId, profileUse: s.profileUse }, w.target, today()).text}</T>
              </View>
            )}
          </Card>
        );
      })}
      <T v="caption" color={colors.dim} style={{ marginTop: space.lg }}>Radar targets by group</T>
      {GROUPS.map((g) => (
        <Row key={g.key} style={{ justifyContent: 'space-between' }}>
          <T v="headline">{g.label}</T>
          <Stepper label="Sets a week" value={own[g.key] ?? 0} min={0} max={40} onChange={(v) => setGroup(g.key, v)} format={(v) => (v ? String(v) : 'None')} />
        </Row>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  lane: { height: 16, borderRadius: 1, backgroundColor: colors.surface2, overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0, backgroundColor: alpha(colors.cyan, 0.16), borderWidth: 1, borderColor: alpha(colors.cyan, 0.5), borderRadius: radius.md },
  bar: { position: 'absolute', top: 4, height: 8, borderRadius: 1 },
  planned: { borderWidth: 1.5, borderColor: colors.cyan, backgroundColor: 'transparent' },
  key: { width: 14, height: 8, borderRadius: 1 },
});
