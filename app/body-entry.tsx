import { useLocalSearchParams, useRouter } from 'expo-router';import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '../src/components/Icon';
import { Field } from '../src/components/Panel';
import { Button, Press, Row, Stepper, T } from '../src/components/ui';
import { corrected, latestContext, readReadings, repeatability, SITES } from '../src/domain/body';
import { toDisplay, toKg } from '../src/domain/plates';
import type { BodySite, SiteReading } from '../src/domain/types';
import { checkOn, viewsOf } from '../src/domain/bodyStudio';
import { latestWeight, today, uid, useStore } from '../src/store';
import { dayLabel } from '../src/meals';
import { colors, plural, radius, space } from '../src/theme';

/** A new weigh-in, or (with `id`) one from the history to correct or delete. */
export default function BodyEntry() {
  const router = useRouter();
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const s = useStore();
  const unit = s.profile.unit;
  const entry = editId ? s.body.find((b) => b.id === editId) : undefined;
  const last = [...s.body].reverse();
  const pick = (k: 'waistCm' | 'chestCm' | 'armCm' | 'thighCm', d: number) => (entry ? entry[k] : null) ?? last.find((b) => b[k])?.[k] ?? d;
  // A weight is saved only when set here (or already in this check): the last weigh-in only places the stepper.
  const [weightSet, setWeightSet] = useState(entry?.weightKg != null);
  const [weight, setWeightV] = useState(Math.round(toDisplay(entry?.weightKg ?? latestWeight(s) ?? 75, unit) * 10) / 10);
  // The last values only place the steppers: a girth is saved only when it was set here (or was already in this entry).
  const [waist, setWaistV] = useState(pick('waistCm', 80));
  const [chest, setChestV] = useState(pick('chestCm', 100));
  const [arm, setArmV] = useState(pick('armCm', 35));
  const [thigh, setThighV] = useState(pick('thighCm', 55));
  const [touched, setTouched] = useState<Record<string, boolean>>(() => ({ waistCm: entry?.waistCm != null, chestCm: entry?.chestCm != null, armCm: entry?.armCm != null, thighCm: entry?.thighCm != null }));
  const touch = (k: string, fn: (v: number) => void) => (v: number) => { fn(v); setTouched((x) => ({ ...x, [k]: true })); };
  const setWaist = touch('waistCm', setWaistV), setChest = touch('chestCm', setChestV), setArm = touch('armCm', setArmV), setThigh = touch('thighCm', setThighV);
  const setWeight = (v: number) => { setWeightV(v); setWeightSet(true); };
  const [measure, setMeasure] = useState(!!(entry && (entry.waistCm || entry.chestCm || entry.armCm || entry.thighCm)));
  // Photos are taken and kept in Body Studio; this sheet only says how many the check holds.
  const shown = entry ? viewsOf(entry.id, s.body, s.photoSessions, s.photoAssets) : [];
  // Left and right girths and skinfolds, every reading typed ("34.2 34.0"): kept, the median used.
  const [detail, setDetail] = useState(!!entry?.sites?.length);
  // The first reading of each site and side is edited here (another context of the same site is kept as it is).
  const [typed, setTyped] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const r of entry?.sites ?? []) out[`${r.site}|${r.side}`] ??= r.values.map(String).join(' ');
    return out;
  });
  const [conditions, setConditions] = useState(entry?.conditions ?? '');
  // Typed readings keep the context (method, tape, who measured) of the reading they edit; readings of the
  // same site taken another way the same day (from the guided screen) are kept as they are.
  const sites = (): SiteReading[] => {
    const own = entry?.sites ?? [];
    const edited = Object.entries(typed).flatMap(([k, text]) => {
      const [site, side] = k.split('|') as [BodySite, SiteReading['side']];
      const kind = SITES.find((x) => x.id === site)?.kind;
      const values = readReadings(text, kind === 'skinfold' ? 1 : 5, kind === 'skinfold' ? 80 : 250);
      const was = own.find((r) => r.site === site && r.side === side);
      const ctx = was ? { ...(was.protocol ? { protocol: was.protocol } : {}), ...(was.instrument ? { instrument: was.instrument } : {}), ...(was.measurer ? { measurer: was.measurer } : {}) } : {};
      return values.length ? [{ site, side, values, ...ctx }] : [];
    });
    // The first reading of each site and side is the one typed here; any further one (another context) stays.
    const others = own.filter((r, i) => own.findIndex((x) => x.site === r.site && x.side === r.side) !== i);
    return [...edited, ...others];
  };
  const [date, setDate] = useState(entry?.date ?? today());
  const shiftDay = (d: number) => {
    const x = new Date(`${date}T12:00:00`);
    x.setDate(x.getDate() + d);
    const next = today(x);
    if (next <= today()) setDate(next);
  };

  const save = () => {
    // A weigh-in on a day that already has a check (photos taken earlier, say) joins it: one check a day,
    // and what that check already holds is kept unless changed here.
    const other = checkOn(s.body, date);
    if (entry && other && other.id !== entry.id) {
      Alert.alert('That day already has a check', `${dayLabel(date)} has its own check. Edit that one instead, or pick another day.`);
      return;
    }
    const base = entry ?? other;
    const id = base?.id ?? uid();
    // Editing a check: hiding the girths clears them. A new weigh-in joining a check: girths it already holds stay.
    const girth = (k: 'waistCm' | 'chestCm' | 'armCm' | 'thighCm', v: number) => (measure ? (touched[k] ? v : base?.[k] ?? null) : entry ? null : base?.[k] ?? null);
    const kept = detail ? sites() : base?.sites ?? [];
    const note = conditions.trim() || (entry ? '' : base?.conditions ?? '');
    s.saveBody({
      id, date, weightKg: weightSet ? toKg(weight, unit) : base?.weightKg ?? null, ...(base?.time ? { time: base.time } : {}),
      waistCm: girth('waistCm', waist), chestCm: girth('chestCm', chest), armCm: girth('armCm', arm), thighCm: girth('thighCm', thigh),
      ...(kept.length ? { sites: kept } : {}),
      ...(note ? { conditions: note } : {}),
    });
    router.back();
  };
  const remove = () => Alert.alert('Delete this check?', `${dayLabel(date)}${entry?.weightKg != null ? ` · ${weight.toFixed(1)} ${unit}` : ''}${shown.length ? `\n${plural(shown.length, 'photo')} of this check will be deleted too.` : ''}`, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { s.deleteBody(entry!.id); router.back(); } },
  ]);

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.xl }}>
      <T v="title">{entry ? 'Edit weigh-in' : 'Body check'}</T>
      {/* The day it was taken: earlier days can be filled in or corrected, never a future one. */}
      <Row style={{ justifyContent: 'center' }} gap={space.lg}>
        <Press onPress={() => shiftDay(-1)} hitSlop={10} label="Previous day"><Icon name="chevron.left" size={16} color={colors.cyan} /></Press>
        <T v="headline" style={{ minWidth: 140, textAlign: 'center' }}>{dayLabel(date)}</T>
        <Press onPress={() => shiftDay(1)} hitSlop={10} label="Next day" disabled={date >= today()}><Icon name="chevron.right" size={16} color={date >= today() ? colors.faint : colors.cyan} /></Press>
      </Row>
      <Stepper label={`Weight ${unit}`} value={weight} onChange={setWeight} step={0.1} min={20} max={500} big format={(v) => (weightSet ? v.toFixed(1) : `${v.toFixed(1)}?`)} />
      {!weightSet && (
        <Press onPress={() => setWeightSet(true)} haptic={false} label="Use the same weight as last time">
          <T v="footnote" color={colors.cyan} style={{ textAlign: 'center' }}>Not weighed yet: set it, or tap here if it is the same as last time</T>
        </Press>
      )}
      <Press onPress={() => setMeasure(!measure)} haptic={false}>
        <Row style={{ justifyContent: 'center' }} gap={6}><Icon name="ruler.fill" size={14} color={colors.cyan} /><T v="label" color={colors.cyan}>{measure ? 'Hide measurements' : 'Add measurements (cm)'}</T></Row>
      </Press>
      {measure && (
        <View style={{ gap: space.lg }}>
          <Row><Stepper label="Waist" value={waist} onChange={setWaist} step={0.5} /><Stepper label="Chest" value={chest} onChange={setChest} step={0.5} /></Row>
          <Row><Stepper label="Arm" value={arm} onChange={setArm} step={0.5} /><Stepper label="Thigh" value={thigh} onChange={setThigh} step={0.5} /></Row>
        </View>
      )}
      <Press onPress={() => setDetail(!detail)} haptic={false}>
        <Row style={{ justifyContent: 'center' }} gap={6}><Icon name="ruler" size={14} color={colors.cyan} /><T v="label" color={colors.cyan}>{detail ? 'Hide left & right, skinfolds' : 'Left & right, skinfolds'}</T></Row>
      </Press>
      {detail && (
        <View style={{ gap: space.sm }}>
          <T v="footnote" color={colors.dim}>Type each reading, a space between them (34.2 34.0): the middle one counts. Same spot, same time of day, before training.</T>
          {SITES.map((site) => (
            <Row key={site.id} gap={space.sm}>
              <T v="label" style={{ flex: 1 }} numberOfLines={1}>{site.name} <T v="caption" color={colors.faint}>{site.kind === 'skinfold' ? 'mm' : 'cm'}</T></T>
              {(site.sided ? (['left', 'right'] as const) : (['center'] as const)).map((side) => (
                <Field key={side} value={typed[`${site.id}|${side}`] ?? ''} onChangeText={(t) => setTyped({ ...typed, [`${site.id}|${side}`]: t })}
                  placeholder={side === 'left' ? 'L' : side === 'right' ? 'R' : '—'} placeholderTextColor={colors.faint} keyboardType="numbers-and-punctuation"
                  style={[styles.reading, !site.sided && { width: 152 }]} />
              ))}
            </Row>
          ))}
          <Field value={conditions} onChangeText={setConditions} placeholder="Conditions · morning, before training, after a pump…" placeholderTextColor={colors.faint} style={[styles.reading, { width: undefined, textAlign: 'left' }]} />
          {/* What the readings can say: corrected girths and how much a change has to be to count. */}
          {(() => {
            const draftEntry = { ...(entry ?? { id: 'x', date, weightKg: null, waistCm: null, chestCm: null, armCm: null, thighCm: null }), sites: sites() };
            const cg = corrected(draftEntry as any);
            // The same error as everywhere else: pairs only within the context of the latest reading (body.ts).
            const pool = [...s.body.filter((b) => b.id !== entry?.id), draftEntry as any];
            const err = (['arm', 'thigh', 'calf'] as const).map((k) => ({ k, r: repeatability(pool, k, latestContext(pool, k) ?? undefined) }));
            return (
              <View style={{ gap: 2 }}>
                {cg.map((c) => <T key={`${c.site}${c.side}`} v="footnote" color={colors.dim}>{SITES.find((x) => x.id === c.site)?.name} {c.side}: {c.cm} cm without the skinfold ring (an estimate of limb size, not pure muscle)</T>)}
                {err.map(({ k, r }) => r.change !== null
                  ? <T key={k} v="footnote" color={colors.faint}>{SITES.find((x) => x.id === k)?.name}: changes under {r.change} cm are within your measuring error ({r.pairs} repeats)</T>
                  : null)}
                {err.every(({ r }) => r.change === null) && <T v="footnote" color={colors.faint}>Take two readings of a site each time: after 5 repeats the app tells you how big a change has to be to be real.</T>}
              </View>
            );
          })()}
        </View>
      )}
      <Press onPress={() => { router.back(); setTimeout(() => router.push('/body-studio'), 350); }} haptic={false}>
        <Row style={{ justifyContent: 'center' }} gap={6}><Icon name="camera.fill" size={14} color={colors.cyan} /><T v="label" color={colors.cyan}>{shown.length ? `${plural(shown.length, 'photo')} in Body Studio` : 'Photos: in Body Studio'}</T></Row>
      </Press>
      <Button kind="lime" title={entry ? 'Save changes' : weightSet ? 'Save' : 'Save without weight'} icon="checkmark" onPress={save} />
      {entry && <Button kind="danger" icon="trash" title="Delete entry" onPress={remove} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  reading: { width: 72, paddingVertical: 8, paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: colors.surface2, color: colors.text, fontSize: 15, textAlign: 'center' },
});
