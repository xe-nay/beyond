import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card, Row, Segmented, T } from '../src/components/ui';
import { nutrientDay, upperStatus } from '../src/domain/energy';
import { formatMicro, MICROS } from '../src/domain/micros';
import { intakeFor, referenceOf, REFERENCE_VERSION } from '../src/domain/references';
import { dayLabel } from '../src/meals';
import { today, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

const STATUS = {
  over: { text: 'Above the upper level', color: colors.amber },
  under: { text: 'Under the upper level (all values known)', color: colors.lime },
  unknown: { text: 'Cannot say: some foods have no value for it', color: colors.steel },
  notEvaluable: { text: 'The upper level is about one form the data does not separate', color: colors.steel },
  none: { text: 'No upper level set', color: colors.faint },
} as const;

/**
 * One day's micronutrients, each as a ledger: from food, from supplements, and how many items have no value.
 * An open, hatched end stands for the unknown: no number is invented for it. Reference profile: US (default)
 * or EFSA, never mixed.
 */
export default function Micros() {
  const { date: asked } = useLocalSearchParams<{ date?: string }>();
  const date = asked ?? today();
  const s = useStore();
  const authority = s.nutritionPrefs.authority;
  const sex = s.profile.sex;
  const intakes = s.intakes;
  const rows = MICROS.filter((m) => referenceOf('US', m.key) || referenceOf('EFSA', m.key)).map((m) => {
    const d = nutrientDay(m.key, date, s.entries, intakes);
    const ref = referenceOf(authority, m.key);
    return { m, d, ref, status: upperStatus(d, ref), intake: intakeFor(ref, sex) };
  }).filter((r) => r.d.known > 0 || r.d.foodUnknown > 0);

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
      <T v="title">Micronutrients · {dayLabel(date)}</T>
      <Segmented options={[{ value: 'US', label: 'US (NIH)' }, { value: 'EFSA', label: 'EFSA' }]} value={authority} onChange={(a) => s.setNutritionPrefs({ authority: a })} />
      <T v="footnote" color={colors.dim}>
        {authority === 'US' ? `US references (${REFERENCE_VERSION.US}), adults 19–50.` : `EFSA upper levels (${REFERENCE_VERSION.EFSA}). EFSA's intake references are not shown: they were not verified from an EFSA source.`}
        {sex ? '' : ' Set your sex in Profile to see intake references.'}
      </T>
      {rows.length === 0 && <T v="footnote" color={colors.faint}>Nothing logged with micronutrient values on this day.</T>}
      {rows.map(({ m, d, ref, status, intake }) => {
        const up = ref?.upper?.value ?? null;
        const scale = Math.max(d.known * 1.25, up ?? 0, intake ?? 0, 1);
        const pct = (v: number) => `${Math.min(100, (v / scale) * 100)}%` as const;
        return (
          <Card key={m.key} style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="headline">{m.label}</T>
              <T v="label">{formatMicro(d.known, m.unit)} known{d.foodUnknown ? ` + ${d.foodUnknown} unknown` : ''}</T>
            </Row>
            <View style={styles.bar} accessible accessibilityLabel={`${m.label}: food ${formatMicro(d.food, m.unit)}, supplements ${formatMicro(d.supplements, m.unit)}${d.foodUnknown ? `, ${d.foodUnknown} items without a value` : ''}${up ? `, upper level ${up} ${m.unit}` : ''}`}>
              <View style={{ width: pct(d.food), backgroundColor: colors.cyan }} />
              <View style={{ width: pct(d.supplements), backgroundColor: colors.lime }} />
              {d.foodUnknown > 0 && <View style={[styles.open, { width: 28 }]} />}
              {up !== null && <View style={[styles.limit, { left: pct(up) }]} />}
              {intake !== null && <View style={[styles.limit, { left: pct(intake), backgroundColor: colors.dim, width: 1 }]} />}
            </View>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="footnote" color={STATUS[status].color} style={{ flex: 1 }}>{STATUS[status].text}</T>
              <T v="footnote" color={colors.faint}>{intake !== null ? `${ref!.intake!.kind} ${intake}` : ''}{up !== null ? `${intake !== null ? ' · ' : ''}${ref!.upper!.kind} ${up} ${m.unit}` : ''}</T>
            </Row>
            {ref?.upper?.note ? <T v="footnote" color={colors.faint}>{ref.upper.note}</T> : null}
          </Card>
        );
      })}
      <T v="footnote" color={colors.faint}>Known amounts only: a food without a value adds nothing known and is counted as unknown. No dose advice is given; for supplements and medicines together, ask a pharmacist or clinician.</T>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 14, borderRadius: 7, backgroundColor: colors.surface2, overflow: 'hidden' },
  open: { borderWidth: 1, borderColor: colors.amber, borderStyle: 'dashed', backgroundColor: alpha(colors.amber, 0.12) },
  limit: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.red },
});
