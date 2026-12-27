import { useRouter } from 'expo-router';import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Field } from '../src/components/Panel';
import { Button, Chip, Press, Row, Stepper, T, Toggle } from '../src/components/ui';
import { REGION_NAMES, REGIONS } from '../src/domain/calc';
import { sleepSpan } from '../src/domain/readiness';
import type { RecoveryCheck, Region } from '../src/domain/types';
import { today, useStore } from '../src/store';
import { colors, radius, space } from '../src/theme';

/** 1–5, with nothing chosen until you choose: an unanswered scale is saved as not answered. */
function Scale({ label, value, onChange, low, high, invert }: { label: string; value: number | null; onChange: (v: number | null) => void; low: string; high: string; invert?: boolean }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}><T v="caption" color={colors.faint}>{label}{value === null ? ' · not answered' : ''}</T><T v="caption" color={colors.faint}>{low} → {high}</T></Row>
      <Row gap={6}>
        {[1, 2, 3, 4, 5].map((v) => {
          const good = invert ? v <= 2 : v >= 4;
          const on = v === value;
          return (
            <Press key={v} onPress={() => onChange(on ? null : v)} label={`${label} ${v} of 5${on ? ', chosen; tap again to clear' : ''}`}
              style={{ flex: 1, height: 46, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? (good ? colors.lime : v === 3 ? colors.cyan : colors.amber) : colors.surface2 }}>
              <T v="headline" color={on ? colors.black : colors.dim}>{v}</T>
            </Press>
          );
        })}
      </Row>
    </View>
  );
}

const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Today's check-in, optional and partial: sleep (bedtime and wake time, across midnight), energy, stress,
 * soreness and where, and pain apart from soreness. Nothing is filled in for you.
 */
export default function CheckIn() {
  const router = useRouter();
  const s = useStore();
  const date = today();
  const prev = s.checks.find((c) => c.date === date);
  const [energy, setEnergy] = useState<number | null>(prev?.energy ?? null);
  const [soreness, setSoreness] = useState<number | null>(prev?.soreness ?? null);
  const [stress, setStress] = useState<number | null>(prev?.stress ?? null);
  const [sore, setSore] = useState<Region[]>(prev?.sore ?? []);
  // Sleep as bedtime and wake time (minutes of the day), not entered until set.
  const [bed, setBed] = useState<number | null>(prev?.sleepStart ? new Date(prev.sleepStart).getHours() * 60 + new Date(prev.sleepStart).getMinutes() : null);
  const [wake, setWake] = useState<number | null>(prev?.sleepEnd ? new Date(prev.sleepEnd).getHours() * 60 + new Date(prev.sleepEnd).getMinutes() : null);
  // A time offered by the app counts only once changed or confirmed (never a default sleep).
  const [sure, setSure] = useState(!!prev?.sleepStart);
  const [cleared, setCleared] = useState(false);
  const pickBed = (v: number) => { setBed(v); setSure(true); };
  const pickWake = (v: number) => { setWake(v); setSure(true); };
  const [pain, setPain] = useState<RecoveryCheck['painLevel']>(prev?.painLevel ?? undefined);
  const [painNew, setPainNew] = useState(!!prev?.painNew);
  const [painWorse, setPainWorse] = useState(!!prev?.painWorse);
  const [note, setNote] = useState(prev?.pain ?? '');
  const span = bed !== null && wake !== null && sure ? sleepSpan(hm(bed), hm(wake), date) : null;

  const save = () => {
    s.saveCheck({
      date, energy, soreness, stress,
      // Hours entered on an older check-in stay unless times are given or sleep was cleared here.
      sleepHours: span ? Math.round((span.minutes / 60) * 10) / 10 : cleared ? null : prev?.sleepHours ?? null,
      ...(span ? { sleepStart: span.start, sleepEnd: span.end } : {}),
      ...(sore.length && (soreness ?? 0) >= 3 ? { sore } : {}),
      ...(pain ? { painLevel: pain } : {}),
      ...(pain && pain !== 'none' ? { painNew, painWorse } : {}),
      ...(note.trim() ? { pain: note.trim() } : {}),
    });
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.xl, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 2 }}>
        <T v="title">How do you feel?</T>
        <T v="footnote" color={colors.dim}>Answer what you like; anything left out stays unknown.</T>
      </View>
      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Sleep{span ? ` · ${Math.floor(span.minutes / 60)} h ${String(span.minutes % 60).padStart(2, '0')}` : bed !== null && wake !== null ? (sure ? ' · check the times' : ' · set or confirm the times') : prev?.sleepHours != null && !cleared ? ` · ${prev.sleepHours} h entered` : ' · not entered'}</T>
        <Row>
          {bed === null ? <Chip label="Bedtime" icon="moon.fill" onPress={() => setBed(23 * 60)} /> : <Stepper label="Bedtime" value={bed} onChange={pickBed} step={15} min={0} max={1439} format={(v) => `${hm(v)}${sure ? '' : '?'}`} />}
          {wake === null ? <Chip label="Wake time" icon="sun.max.fill" onPress={() => setWake(7 * 60)} /> : <Stepper label="Woke" value={wake} onChange={pickWake} step={15} min={0} max={1439} format={(v) => `${hm(v)}${sure ? '' : '?'}`} />}
        </Row>
        <Row gap={6}>
          {bed !== null && wake !== null && !sure && <Chip label="These times are right" icon="checkmark" onPress={() => setSure(true)} />}
          {(bed !== null || wake !== null || (prev?.sleepHours != null && !cleared)) && <Chip label="No sleep entry" onPress={() => { setBed(null); setWake(null); setSure(false); setCleared(true); }} />}
        </Row>
      </View>
      <Scale label="Energy" value={energy} onChange={setEnergy} low="drained" high="great" />
      <Scale label="Stress" value={stress} onChange={setStress} low="calm" high="very" invert />
      <Scale label="Soreness" value={soreness} onChange={setSoreness} low="none" high="very" invert />
      {(soreness ?? 0) >= 3 && (
        <View style={{ gap: space.sm }}>
          <T v="caption" color={colors.faint}>Sore where (optional)</T>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {REGIONS.map((r) => <Chip key={r} label={REGION_NAMES[r]} active={sore.includes(r)} onPress={() => setSore(sore.includes(r) ? sore.filter((x) => x !== r) : [...sore, r])} />)}
          </Row>
        </View>
      )}
      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Pain (not soreness){pain ? '' : ' · not answered'}</T>
        <Row gap={6}>{(['none', 'mild', 'sharp'] as const).map((p) => <Chip key={p} label={p === 'none' ? 'None' : p === 'mild' ? 'Mild' : 'Sharp'} active={pain === p} onPress={() => setPain(pain === p ? undefined : p)} />)}</Row>
        {pain && pain !== 'none' && (
          <>
            <Row style={{ justifyContent: 'space-between' }}><T v="label">New</T><Toggle value={painNew} onChange={setPainNew} /></Row>
            <Row style={{ justifyContent: 'space-between' }}><T v="label">Getting worse</T><Toggle value={painWorse} onChange={setPainWorse} /></Row>
            <Field value={note} onChangeText={setNote} placeholder="Where, and when it hurts (optional, stays on this iPhone)" placeholderTextColor={colors.faint}
              style={{ paddingVertical: 11, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surface2, color: colors.text, fontSize: 15 }} />
          </>
        )}
      </View>
      <Button title="Save" icon="checkmark" onPress={save} />
    </ScrollView>
  );
}
