import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { exercises } from '../src/catalog';
import { Box } from '../src/components/Panel';
import { Button, Chip, Row, T, Toggle } from '../src/components/ui';
import { buildCoachExport, MODULES, type Module } from '../src/domain/coachExport';
import { cacheText } from '../src/storage';
import { foodDaysOf, today, useStore } from '../src/store';
import { colors, radius, space } from '../src/theme';

/**
 * Your training as one JSON file for an AI coach: targets next to what you did, set by set, and the
 * modules you choose. Saved or shared by you; the app sends nothing. Photos and your name are never in it.
 */
export default function CoachExport() {
  const s = useStore();
  const [weeks, setWeeks] = useState(8);
  const [mods, setMods] = useState<Module[]>(['plans', 'workouts', 'cardio', 'coverage', 'readiness']);
  const [done, setDone] = useState<string | null>(null);
  const [pain, setPain] = useState(false); // pain notes: personal health notes, only when chosen for this export
  const range = useMemo(() => {
    const from = new Date(`${today()}T12:00:00`);
    from.setDate(from.getDate() - weeks * 7 + 1);
    const to = new Date(`${today()}T12:00:00`);
    to.setDate(to.getDate() + 14); // two weeks of plan ahead
    return { from: today(from), to: today(to) };
  }, [weeks]);
  const hasPain = s.checks.some((c) => (c.pain || (c.painLevel && c.painLevel !== 'none') || c.painNew || c.painWorse) && c.date >= range.from);
  // The file's exportedAt is kept: a decision file sent back must name it (domain/decision.ts).
  const make = () => {
    const x = buildCoachExport({ profile: s.profile, sessions: s.sessions, cardio: s.cardio, body: s.body, checks: s.checks, entries: s.entries, planFiles: s.planFiles, exercises, equipmentProfiles: s.equipmentProfiles, profileUse: s.profileUse, blocks: s.blocks, targets: s.targets, foodDays: foodDaysOf(s), nutritionPrefs: s.nutritionPrefs }, range.from, range.to, mods, new Date(), { painNotes: pain && mods.includes('readiness') }) as { exportedAt: string };
    s.recordExport(x.exportedAt);
    return JSON.stringify(x, null, 1);
  };
  const count = useMemo(() => {
    const x = s.sessions.filter((y) => y.date >= range.from && y.date <= today() && (y.finishedAt || y.sets.length));
    return { workouts: x.length, sets: x.reduce((n, y) => n + y.sets.length, 0) };
  }, [s.sessions, range]);
  const toggle = (m: Module) => setMods(mods.includes(m) ? mods.filter((x) => x !== m) : [...mods, m]);

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <View style={{ gap: 2 }}>
        <T v="title">Export for an AI coach</T>
        <T v="footnote" color={colors.dim}>One JSON file with your plan and every set you did, next to its target. Give it to an AI chat with the import guide and ask for your next plan.</T>
      </View>
      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>History</T>
        <Row gap={space.sm}>{[4, 8, 12, 26].map((n) => <Chip key={n} label={`${n} weeks`} active={weeks === n} onPress={() => setWeeks(n)} />)}</Row>
        <T v="footnote" color={colors.dim}>{count.workouts} workouts · {count.sets} sets · plus the next two weeks of plan</T>
      </View>
      <Box style={styles.panel}>
        {MODULES.map((m, i) => (
          <Row key={m.id} style={[{ paddingVertical: space.sm }, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="headline">{m.label}</T>
              <T v="footnote" color={colors.dim}>{m.detail}</T>
            </View>
            <Toggle value={mods.includes(m.id)} onChange={() => toggle(m.id)} />
          </Row>
        ))}
      </Box>
      {mods.includes('readiness') && hasPain && (
        <Row style={styles.panel}>
          <View style={{ flex: 1, gap: 2, paddingVertical: space.sm }}>
            <T v="headline">Include pain notes</T>
            <T v="footnote" color={colors.dim}>Off by default: what you wrote about pain stays on this iPhone unless you turn this on for this file.</T>
          </View>
          <Toggle value={pain} onChange={setPain} />
        </Row>
      )}
      <T v="footnote" color={colors.faint}>Never included: photos, your name, notes on foods{pain ? '' : ', pain notes'}. The file lists what was left out. Unknown values stay empty, never guessed. Nothing is sent: you choose where the file goes.</T>
      <Button kind="lime" icon="square.and.arrow.up" title="Share the file" onPress={async () => {
        const uri = cacheText(`beyond-coach-export-${today()}.json`, make());
        await Sharing.shareAsync(uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Beyond coach export' });
        setDone('shared');
      }} />
      <Button kind="secondary" icon={done === 'copied' ? 'checkmark' : 'doc.on.doc'} title={done === 'copied' ? 'Copied' : 'Copy as text'} onPress={async () => { await Clipboard.setStringAsync(make()); setDone('copied'); }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.xs },
});
