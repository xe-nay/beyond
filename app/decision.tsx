import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { exercises } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Box } from '../src/components/Panel';
import { Button, Card, Chip, Press, Row, T } from '../src/components/ui';
import { groupsOf, readDecision, type DecisionPreview, type GroupKey } from '../src/domain/decision';
import { readUri } from '../src/storage';
import { foodDaysOf, latestWeight, today, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

const LABEL: Record<GroupKey, string> = { training: 'Training plan', nutrition: 'Food targets', reminders: 'Reminders' };

/**
 * A decision file from your outside coach, read like a pull request: checks first, then each part with its
 * changes. Tick the parts you accept; Apply changes all of them or none. Nothing runs from the file.
 */
export default function Decision() {
  const router = useRouter();
  const s = useStore();
  const [d, setD] = useState<DecisionPreview | null>(null);
  const [pick, setPick] = useState<GroupKey[]>([]);
  const [result, setResult] = useState<string | null>(null);
  // As in your own food review: an illness in the last two weeks holds any food change.
  const [ill, setIll] = useState<boolean | null>(null);
  const read = (text: string) => {
    const x = readDecision(text, exercises, { sessions: s.sessions, planFiles: s.planFiles, targets: s.targets, exports: s.coachExports, receipts: s.decisionIds.map((id) => ({ id })), lastReviewAt: s.nutritionPrefs.lastReviewAt, weightKg: latestWeight(s), today: today(), food: { entries: s.entries, complete: foodDaysOf(s), body: s.body, bandPct: s.nutritionPrefs.bandPct } });
    setD(x);
    setPick(groupsOf(x));
    setResult(null);
  };
  const choose = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', 'public.json'], copyToCacheDirectory: true });
    if (!r.canceled && r.assets[0]) read(await readUri(r.assets[0].uri));
  };
  const last = s.decisions.find((r) => !r.undone);

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
      <T v="title">Decision from your coach</T>
      <T v="footnote" color={colors.dim}>A “beyond-decision” file, made from a coach export of this iPhone. Nothing applies until you confirm, and past workouts are never changed.</T>
      <Row gap={space.sm}>
        <Button small kind="secondary" icon="doc.badge.plus" title="Choose file" onPress={choose} style={{ flex: 1 }} />
        <Button small kind="secondary" icon="doc.on.clipboard" title="Paste" onPress={async () => read(await Clipboard.getStringAsync())} style={{ flex: 1 }} />
      </Row>
      {d && (
        <>
          <Card style={{ gap: 6 }}>
            <T v="caption" color={colors.dim}>Checks</T>
            {[
              ['Made from an export of this iPhone', !d.errors.some((e) => e.startsWith('$.basedOn'))],
              ['Not applied before', !d.errors.some((e) => e.includes('already applied'))],
              ['Past and started workouts untouched', !d.errors.some((e) => e.includes('history') || e.includes('not started'))],
              ['Plan revision matches', !d.errors.some((e) => e.includes('baseRevision'))],
              ['Food targets as the coach saw them', !d.errors.some((e) => e.includes('expectCurrent'))],
            ].map(([label, ok]) => (
              <Row key={label as string} gap={6}><T v="label" color={ok ? colors.lime : colors.amber}>{ok ? '✓' : '✕'}</T><T v="label">{label as string}</T></Row>
            ))}
            {d.errors.length > 0 && <View style={{ gap: 2, paddingTop: space.sm }}>{d.errors.map((e) => <T key={e} v="footnote" color={colors.amber}>{e}</T>)}</View>}
          </Card>
          {d.rationale ? <Card><T v="caption" color={colors.dim}>Why</T><T v="label">{d.rationale}</T></Card> : null}
          {groupsOf(d).map((g) => {
            const on = pick.includes(g);
            return (
              <Card key={g} style={{ gap: space.sm }}>
                <Press onPress={() => setPick(on ? pick.filter((x) => x !== g) : [...pick, g])} label={`${on ? 'Untick' : 'Tick'} ${LABEL[g]}`}>
                  <Row gap={space.sm}>
                    <Box style={[styles.box, on && { backgroundColor: colors.cyan, borderColor: colors.cyan }]}>{on && <Icon name="checkmark" size={13} color={colors.black} />}</Box>
                    <T v="headline">{LABEL[g]}</T>
                  </Row>
                </Press>
                {g === 'training' && d.training && d.training.changes.map((c, i) => (
                  <Box key={i} style={styles.diff}><T v="footnote" color={colors.cyan}>{c.date} · {c.title}</T><T v="footnote" color={colors.dim}>{c.detail}</T></Box>
                ))}
                {g === 'training' && d.training && <T v="footnote" color={colors.faint}>Plan revision {d.training.from} → {d.training.to}, applied whole.</T>}
                {g === 'nutrition' && d.nutrition && (
                  <View style={{ gap: 2 }}>
                    <Box style={[styles.diff, { backgroundColor: alpha(colors.red, 0.12) }]}><T v="footnote" color="#ff9d97">− {d.nutrition.from.kcal} kcal · P {d.nutrition.from.protein} · C {d.nutrition.from.carbs} · F {d.nutrition.from.fat}</T></Box>
                    <Box style={[styles.diff, { backgroundColor: alpha(colors.lime, 0.12) }]}><T v="footnote" color={colors.lime}>+ {d.nutrition.to.kcal} kcal · P {d.nutrition.to.protein} · C {d.nutrition.to.carbs} · F {d.nutrition.to.fat}</T></Box>
                    <T v="footnote" color={colors.dim}>{d.nutrition.why}</T>
                  </View>
                )}
                {g === 'reminders' && d.reminders.map((r, i) => <T key={i} v="footnote" color={colors.dim}>· {r.text} (a reminder, not a record)</T>)}
              </Card>
            );
          })}
          {pick.includes('nutrition') && (
            <Card style={{ gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <T v="label">Ill in these two weeks?</T>
                <Row gap={6}><Chip label="No" active={ill === false} onPress={() => setIll(false)} /><Chip label="Yes" active={ill === true} onPress={() => setIll(true)} /></Row>
              </Row>
              {ill && <T v="footnote" color={colors.amber}>Then food targets stay as they are: untick Food targets to apply the rest.</T>}
            </Card>
          )}
          {result && <T v="footnote" color={colors.amber}>{result}</T>}
          {groupsOf(d).length > 0 && (
            <Row gap={space.sm}>
              <Button small kind="secondary" title="Reject" style={{ flex: 1 }} onPress={() => router.back()} />
              <Button small kind="lime" icon="checkmark" title={pick.length < groupsOf(d).length ? `Apply ${pick.length}, decline ${groupsOf(d).length - pick.length}` : 'Apply all'} disabled={!pick.length || (pick.includes('nutrition') && ill !== false)} style={{ flex: 1.4 }} onPress={() => {
                const err = s.applyDecision(d, pick);
                if (err) setResult(err); else router.back();
              }} />
            </Row>
          )}
        </>
      )}
      {last && !d && (
        <Card style={{ gap: space.sm }}>
          <T v="caption" color={colors.dim}>Last applied · {new Date(last.at).toLocaleDateString()}</T>
          <T v="label">{last.id}: {last.applied.map((g) => LABEL[g]).join(', ')}</T>
          <Button small kind="secondary" icon="arrow.counterclockwise" title="Undo it" onPress={() => setResult(s.undoDecision(last.id) ? 'Undone.' : 'Cannot undo: something it changed has changed since (a workout started, the plan or targets edited).')} />
          {result && <T v="footnote" color={colors.dim}>{result}</T>}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  box: { width: 24, height: 24, borderRadius: radius.md, borderWidth: 2, borderColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  diff: { borderRadius: radius.sm, backgroundColor: colors.surface2, paddingHorizontal: space.md, paddingVertical: 8 },
});
